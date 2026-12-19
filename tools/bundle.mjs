// Joins the app's scripts into one file (app.bundle.js) so the phone loads one script instead of a chain of five.
// Edit the source files listed below, then run:  npm run bundle
// CI fails if app.bundle.js is out of date (npm test checks it).
import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";
import { transformSync } from "esbuild";
import { syncIos } from "./ios-version.mjs";

const root = path.resolve(new URL("..", import.meta.url).pathname);
// Order matters: later files patch functions defined in earlier ones.
export const SOURCES = [
  "app.js",
  "v11.js",
  "v12.js",
  "hub.js",
  "v13.js",
  "features/errors.js",
  "features/pro-sync.js",
  "features/escalate.js",
  "features/import.js",
  "features/report.js",
  "features/geo.js",
  "features/rally-map.js",
  "features/integrations.js",
  "features/cleanup.js",
  "features/newdots.js",
  "features/invite.js",
  "features/team.js",
  "features/feedseen.js","features/open-feed.js",
  "features/tour.js",
  "features/tiles17.js",
  "features/harp-tile.js",
  "features/utilities.js",
  "features/roster-scan.js",
  "features/simple.js",
  "features/tools-glass.js",
  "features/wow.js",
  "features/es.js",
  "features/live.js",
  "features/account.js",
  "features/teams.js",
  "features/visitors.js",
  "features/contacts.js",
  "features/people-delete.js",
  "features/phone-edit.js",
  "features/rank-edit.js",
  "features/event-gonogo.js",
  "features/login-links.js",
  "features/keep-deleted.js",
  "features/feed-coleaders.js",
  "features/team-alerts.js",
  "features/cal-everyone.js",
  "features/cal-pick.js",
  "features/cal-mix.js",
  "features/send-out.js",
  "features/co-command.js",
  "features/adoption.js",
  "features/drills.js",
  "features/pro-safety.js",
  "features/org-suite.js",
  "features/mode-words.js",
  "features/family.js",
  "features/roster-import.js",
  "features/add-people.js",
  "features/whoami.js",
  "features/news.js",
  "features/owner.js",
  "features/access-level.js",
  "features/tool-access.js","features/permissions.js","features/gear.js","features/licensing.js",
  "features/rooms.js",
  "features/home-clear.js",
  "features/act-ruler.js",
  "features/greet.js",
  "features/text-link.js",
  "features/buddy.js","features/logbook.js","features/tasks.js",
  "features/relay.js",
  "features/translate.js",
  "features/assist.js",
  "features/settings-ios.js",
  "features/loc-pause.js",
  "features/siri-shortcuts.js",
  "features/safety-plus.js",
  "features/feed-photos.js",
  "features/me-page.js",
  "features/header.js",
  "features/feed-tabs.js",
  "features/paste-button.js",
  "features/stay-view.js",
  "features/feed-dates.js",
  "features/no-doubles.js",
  "features/status-done.js",
  "features/feed-poll.js",
  "features/my-checkin.js",
  "features/quick-safe.js",
  "features/harp.js",
  "features/ck-missing.js",
  "features/stale-24h.js",
  "features/nudge.js",
  "features/status-by.js",
  "features/live-status.js",
  "features/ask-roster.js",
  "features/feed-reply.js",
  "features/one-feed.js",
  "features/feed-chat.js",
  "features/notif-open.js",
  "features/change-focus.js",
  "features/slide-check.js",
  "features/feed-ring.js",
  "features/feed-badge.js",
  "features/signals.js",
  "features/talk.js",
  "features/chat-media.js",
  "features/team-chat.js",
  "features/official.js",
  "features/feed-react.js",
  "features/dm-as.js",
  "features/dm-push.js",
  "features/inbox-private.js",
  "features/search.js",
  "features/quiet-hours.js",
  "features/sos.js",
  "features/geofence.js","features/my-top.js",
  "features/member-feed.js",
  "features/person-page.js",
  "features/online.js",
  "features/swipe-tiles.js",
  "features/today-ticker.js",
  "features/duty-swap.js",
  "features/visitor-login.js",
  "features/move.js",
  "features/stable-ids.js",
  "features/sec-checkins.js",
  "features/field-mode.js",
  "features/feed-drift.js",
  "features/blue-ramp.js",
  "features/profile-photo.js","features/home-donut.js","features/scroll-keep.js","features/today-week.js","features/sync-state.js","features/feed-everyone.js","features/auto-seen.js","features/wom-extras.js","features/reply-thread.js","features/inbox-everywhere.js","features/tap-targets.js","features/tiers.js","features/growth.js","features/invite-after.js","features/addons.js","features/tally.js","features/verified.js","features/person-verify.js",
  "features/five-tabs.js",
  "features/my-profile.js",
  "features/no-signal-demo.js",
  "features/acting-as.js",
  "features/reconnect.js",
  "features/notify-types.js",
  "features/alert-log.js",
  "features/roster-email.js",
  "features/team-name.js",
  "features/tool-switches.js",
  "features/join-team.js",
  "features/my-contact.js",
  "features/my-rank.js",
  "features/team-code.js",
  "features/tally-howto.js",
  "features/people-screen.js",
  "features/status-filter.js",
  "features/feed-dock.js",
  "features/messages.js",
  "features/cal-scope.js",
  "features/people-card.js",
  "features/a11y.js",
];

export function build() {
  let out = "/* Accounted For: generated by tools/bundle.mjs from " + SOURCES.join(", ") + ". Do not edit; edit the sources. */\n";
  for (const f of SOURCES) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    acorn.parse(src, { ecmaVersion: "latest", sourceType: "script" }); // each file must parse on its own
    out += "\n/* ===== " + f + " ===== */\n" + src.replace(/\s*$/, "") + "\n";
  }
  out += "\nwindow.__appReady=true;\n";
  acorn.parse(out, { ecmaVersion: "latest", sourceType: "script" }); // and together (catches clashing top-level names)
  // Smaller file, faster open. Whitespace and comments only: names are NOT shortened because the app's features
  // patch each other by function name (render=function(){...}) and the tests call them by name.
  const min = transformSync(out, { minifyWhitespace: true, minifyIdentifiers: false, minifySyntax: false, legalComments: "none", charset: "utf8", target: "es2020" }).code;
  acorn.parse(min, { ecmaVersion: "latest", sourceType: "script" });
  return "/* Accounted For: generated by tools/bundle.mjs (whitespace-minified) from " + SOURCES.length + " source files. Do not edit; edit the sources. */\n" + min;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const out = build();
  const file = path.join(root, "app.bundle.js");
  // version.json tells installed web apps a newer version is live (app.html checks it on open and on return)
  const av = (fs.readFileSync(path.join(root, "app.html"), "utf8").match(/window\.AV="([^"]+)"/) || [])[1];
  // "nb" = the oldest store-app build that can run this code over the air (ota.js). Raise tools/ota-min.txt when a change needs a new native piece.
  const nb = fs.readFileSync(path.join(root, "tools/ota-min.txt"), "utf8").trim();
  const vfile = path.join(root, "version.json"), vjson = JSON.stringify({ v: av, nb }) + "\n";
  if (process.argv.includes("--check")) {
    if (!av || (fs.existsSync(vfile) ? fs.readFileSync(vfile, "utf8") : "") !== vjson) { console.error("version.json is out of date. Run: npm run bundle"); process.exit(1); }
    const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (cur !== out) { console.error("app.bundle.js is out of date. Run: npm run bundle"); process.exit(1); }
    console.log("app.bundle.js is up to date");
  } else {
    fs.writeFileSync(file, out);
    fs.writeFileSync(vfile, vjson);
    // the iPhone app's version and build number follow version.json (tools/ios-version.mjs)
    const ios = syncIos({ vjsonText: vjson });
    console.log("app.bundle.js written (" + Math.round(out.length / 1024) + " KB from " + SOURCES.length + " files); iPhone version " + ios.version + " build " + ios.build);
  }
}
