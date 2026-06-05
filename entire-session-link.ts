/**
 * Entire Session Link
 *
 * Shows a clickable link in the Pi footer that opens the current Pi session
 * on Entire (https://entire.io).
 *
 * The link is repo-scoped when an Entire/GitHub remote is detected:
 *   https://entire.io/gh/:org/:repo/sessions/:sessionId
 * and falls back to a bare session link otherwise:
 *   https://entire.io/sessions/:sessionId
 *
 * Configuration (env vars):
 * - ENTIRE_BASE_URL  Base URL of the Entire web app. Default: https://entire.io
 *
 * Use `/entire-session` to print the link on demand.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { execSync } from "node:child_process";

type ExtensionCtx = {
	cwd: string;
	hasUI: boolean;
	sessionManager: { getSessionId?: () => string | undefined };
	ui: {
		notify: (message: string, level?: string) => void;
		setStatus: (id: string, text: string | undefined) => void;
		theme: { fg: (color: string, text: string) => string };
	};
};

const STATUS_ID = "entire-session";

function normalizeBaseUrl(raw: string | undefined): string {
	return (raw?.trim() || "https://entire.io").replace(/\/+$/, "");
}

function getGitRemote(cwd: string): { org: string; repo: string } | null {
	try {
		const remote = execSync("git remote get-url origin", {
			cwd,
			encoding: "utf-8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();

		const entireMatch = remote.match(/^entire:\/\/[^/]+\/gh\/([^/]+)\/([^/?#]+?)(?:\.git)?(?:[?#].*)?$/);
		if (entireMatch) return { org: decodeURIComponent(entireMatch[1]!), repo: decodeURIComponent(entireMatch[2]!) };

		const githubMatch = remote.match(/github\.com[/:]([^/]+)\/(.+?)(?:\.git)?$/);
		return githubMatch ? { org: githubMatch[1]!, repo: githubMatch[2]! } : null;
	} catch {
		return null;
	}
}

function getSessionUrl(ctx: ExtensionCtx): string | undefined {
	const id = ctx.sessionManager.getSessionId?.();
	if (!id) return undefined;

	const base = normalizeBaseUrl(process.env.ENTIRE_BASE_URL);
	const remote = getGitRemote(ctx.cwd);
	if (remote) {
		return `${base}/gh/${encodeURIComponent(remote.org)}/${encodeURIComponent(remote.repo)}/sessions/${encodeURIComponent(id)}`;
	}
	return `${base}/sessions/${encodeURIComponent(id)}`;
}

/** OSC 8 hyperlink (BEL-terminated, matching the trail-link extension). */
function hyperlink(url: string, label: string): string {
	return `\x1b]8;;${url}\x07${label}\x1b]8;;\x07`;
}

function renderStatus(ctx: ExtensionCtx) {
	if (!ctx.hasUI) return;
	const url = getSessionUrl(ctx);
	if (!url) {
		ctx.ui.setStatus(STATUS_ID, undefined);
		return;
	}
	ctx.ui.setStatus(STATUS_ID, ctx.ui.theme.fg("accent", hyperlink(url, "Session ↗")));
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx: ExtensionCtx) => {
		renderStatus(ctx);
	});

	pi.registerCommand("entire-session", {
		description: "Show the Entire link for the current session",
		handler: async (_args: string, ctx: ExtensionCtx) => {
			const url = getSessionUrl(ctx);
			if (!url) {
				ctx.ui.notify("No persisted session yet — start a turn first.", "error");
				return;
			}
			renderStatus(ctx);
			ctx.ui.notify(url, "info");
		},
	});
}
