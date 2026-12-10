"""Harbor installed-agent adapter for Chime (the hand-rolled coding-agent CLI this
project is building — see D:\\projects\\chime). Lets `harbor run -a agents.chime_agent:ChimeAgent`
drive Chime's real AgentLoop + tool registry against a Terminal-Bench task.

Chime has no API key of its own — this adapter forwards the HOST's OPENROUTER_API_KEY
into the container at run time. Chime's model choice (openrouter/free) is hardcoded in
packages/providers/src/openrouter.ts, not something Harbor's own --model flag controls,
so model_name is accepted but ignored.
"""

import os
import shlex
from pathlib import Path
from typing import override

from harbor.agents.installed.base import BaseInstalledAgent, with_prompt_template
from harbor.agents.installed.node_install import nvm_node_install_snippet
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

# A clean, build-free export of the chime working tree (git-tracked files plus any
# uncommitted edits, minus node_modules/.turbo/dist/.git) — regenerate with:
#   tar --exclude='.git' --exclude='node_modules' --exclude='.turbo' --exclude='dist' \
#       --exclude='.env' -cf - . | tar -xf - -C <this path>
# run from the chime repo root, whenever the repo changes after this was last built.
CHIME_EXPORT_DIR = Path(r"C:\Users\Uni\AppData\Local\Temp\chime-tbench-export")

REMOTE_CHIME_DIR = "/chime"
NODE_MAJOR = 24  # Chime is Node 24+, ESM-only.


class ChimeAgent(BaseInstalledAgent):
    @staticmethod
    @override
    def name() -> str:
        return "chime"

    @override
    def version(self) -> str | None:
        return None

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        if not CHIME_EXPORT_DIR.is_dir():
            raise FileNotFoundError(
                f"Chime export not found at {CHIME_EXPORT_DIR} — see this file's "
                "module docstring for how to regenerate it."
            )
        await self.ensure_system_dependencies(environment, ("curl", "git", "ca_certificates"))
        await environment.upload_dir(CHIME_EXPORT_DIR, REMOTE_CHIME_DIR)
        # upload_dir lands as root; the agent user needs write access for pnpm install.
        await self.exec_as_root(
            environment, command=f"chown -R $(id -u {environment.default_user}):$(id -g {environment.default_user}) {REMOTE_CHIME_DIR}"
        )

        await self.exec_as_agent(
            environment,
            command=(
                "set -euo pipefail; "
                f"{nvm_node_install_snippet(NODE_MAJOR)} && "
                "npm install -g pnpm && "
                # Not --frozen-lockfile: this uploads a fresh export of the live working
                # tree each time, which can be ahead of the committed lockfile mid-session.
                f"cd {REMOTE_CHIME_DIR} && pnpm install && pnpm turbo run build"
            ),
            timeout_sec=900,
        )

    @override
    @with_prompt_template
    async def run(
        self,
        instruction: str,
        environment: BaseEnvironment,
        context: AgentContext,
    ) -> None:
        api_key = os.environ.get("OPENROUTER_API_KEY")
        if not api_key:
            raise ValueError(
                "OPENROUTER_API_KEY must be set on the host running `harbor run` — "
                "Chime forwards it into the container; it has no other way to authenticate."
            )

        command = (
            'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; '
            f"cd {REMOTE_CHIME_DIR}/packages/cli && "
            f"npx tsx src/index.ts run {shlex.quote(instruction)} --workdir /app --yolo"
        )
        await self.exec_as_agent(
            environment,
            command=command,
            env={"OPENROUTER_API_KEY": api_key},
            timeout_sec=600,
        )
