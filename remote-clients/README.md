# Remote clients

Is someone else connected to this computer?

<img src="../docs/remote-clients.png" width="480" alt="1 connected, and its tooltip with the computer's name, address and time">

A small indicator for a computer you reach from Herdr on another one: a dot and
**1 connected** while another computer's Herdr is connected to this one over
SSH. Hover it for the address and the time the connection started. It is empty
when nobody is connected.

It means *connected*, not *watching*: a computer counts for as long as its Herdr
holds the connection, whether or not anyone looks at a terminal here. Plain SSH
logins don't count.

## How it works

A connected Herdr runs `herdr-core connect` on this computer, below the SSH
server. While the window is visible, the mod lists the running processes every
10 seconds (30 on Windows) and looks for that. It only reads, sends nothing, and
needs nothing on the connecting computer.

- **macOS / Linux:** uses `ps`. The address comes from the `SSH_CONNECTION`
  variable of the `herdr-core` process; nothing else is read from it.
- **Windows:** uses Windows PowerShell and `netstat`. When several addresses
  have an SSH connection open, Windows doesn't tell which one belongs to which
  Herdr, so the tooltip lists the open connections instead.

What it finds is also in the shared `remote.clients` key, for other mods (the
[office-rooms](../office-rooms/README.md) camera reads it): `{ count, unknown,
tip }`, where `tip` is the tooltip's text (or the error, when `unknown`). The
first look after the mod starts always writes it.

Machines added with `hc machine add --via` (a command other than SSH) aren't
seen. Behind a VPN or a jump host, the address is the one this computer sees.
If the processes can't be listed, it says **connections unknown**.

## Install

Use Herdr 0.1.21 or newer. Install the mod on the computer that should show the
indicator. From the root of the checkout, run the commands for your OS. They stop
if the mod is already installed.

**macOS / Linux**

```sh
mods="${HERDR_APP_HOME:-${XDG_CONFIG_HOME:-$HOME/.config}/herdr-app}/mods"
mkdir -p "$mods" &&
  mkdir "$mods/remote-clients" &&
  cp -R remote-clients/. "$mods/remote-clients/"
```

**Windows (PowerShell)**

```powershell
& {
    $app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME }
           elseif ($env:XDG_CONFIG_HOME) { Join-Path $env:XDG_CONFIG_HOME "herdr-app" }
           else { Join-Path $HOME ".config\herdr-app" }
    $mods = Join-Path $app "mods"
    $target = Join-Path $mods "remote-clients"
    New-Item -ItemType Directory -Force -Path $mods -ErrorAction Stop | Out-Null
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    Copy-Item -Path ".\remote-clients\*" -Destination $target -Recurse -ErrorAction Stop
}
```

## Setup

Add a block to a custom layout, for example at the end of a status bar row or
above the sidebar's footer:

```json
{
  "id": "remote-clients",
  "type": "block",
  "content": { "mod": "remote-clients", "props": { "names": { "192.0.2.10": "laptop" } } },
  "size": { "px": 130 }
}
```

All props are optional:

| Prop | What it does |
|---|---|
| `names` | Your names for addresses, shown in the tooltip. |
| `border` | `true` draws a line along the top, to match a status bar that has one. |
| `padding` | Space at the left and right, in pixels (14). |

Below 110 px wide, it shows only the number.

## Verify

Run `node --test` from this folder, and `herdr-app check remote-clients` from the
root of the checkout. To see it work, connect to this computer from Herdr on
another one (`hc machine add`): the indicator appears within 10 seconds, or 35 on
Windows, and goes away as soon after that Herdr disconnects.
