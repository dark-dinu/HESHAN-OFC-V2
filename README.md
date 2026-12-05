# HESHAN-OFC-V2
© 2026 MR HESHAN MD TECH WEB

## Setup
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `MONGODB_URI` (required).
3. `npm start`, open the web portal and link with a pairing code or QR.

Type `.menu` in WhatsApp to see all commands. Add new commands by dropping a file in `/commands`.

## Settings (owner only)
`.setting` opens the panel - reply with a code such as `2.1` (private), `2.2` (public), `2.3` (group), `5.1` (anti-delete on) ...
Or use direct commands: `.mode private|public|group`, `.antidelete on|off`, `.antiviewonce on|off`, `.anticall on|off`,
`.stseen on|off`, `.stract on|off`, `.autosave on|off`, `.antisend me|from` ...

## Writing commands
Each file in `/commands` exports one command object or an array. Optional hooks:
* `attach(sock)` - register a background `sock.ev` listener. index.js calls it ONCE per socket right after connecting.
* `onText(ctx)` - called for every non-command text message; return `true` if you handled it.
