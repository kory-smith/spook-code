# Vim mode

Turn on **Settings → Chat → Vim mode** to use vim keys in the web and desktop apps. It covers
the composer and every multi-line text box, and it adds keys for moving around the app.

## Editing text

Text boxes start in insert mode, so typing works as usual. Press Escape or `Ctrl+[` for normal
mode. If a menu is open, the first Escape closes it.

Motions, operators, text objects, visual mode, `.`, registers, marks, macros, `/` search, and
`:s` work as they do in vim. `:` commands that act on files, such as `:w`, do not apply.

- Enter still sends from normal mode, and app shortcuts keep working. Tab, Shift+Tab, Page Up,
  and Page Down keep their usual behavior.
- A text box returns to insert mode after you send or when focus leaves it, so your next
  keystrokes are text.
- `j` and `k` move by line break, so a wrapped paragraph counts as one line. In the composer,
  use `gj` and `gk` to move by visual line. Other text boxes move by line break for both, and
  they do not highlight search matches.
- Yanks are shared between text boxes but stay in the app. Use the `"+` register, as in `"+y`,
  for the system clipboard. Browsers only allow this on HTTPS or localhost.
- Off macOS, `Ctrl` keys stay with the app and browser, except `Ctrl+R`, `Ctrl+D`, and `Ctrl+U`.
- Block visual mode is not supported. Single-line fields such as search boxes keep their usual
  keys, and the terminal is unchanged.

## Moving around the app

These keys work when focus is outside a text box. Typing elsewhere no longer jumps to the
composer; press `i` to go there.

| Keys     | Action                                                          |
| -------- | --------------------------------------------------------------- |
| `j` `k`  | Scroll the current pane, or move through a focused list or menu |
| `h` `l`  | Move left and right in a focused list                           |
| `d` `u`  | Scroll half a page                                              |
| `gg` `G` | Go to the top or bottom                                         |
| `J` `K`  | Next or previous thread                                         |
| `H` `L`  | Previous or next workspace area                                 |
| `i`      | Focus the composer                                              |
| `:`      | Command palette                                                 |
| `/`      | Find in the thread                                              |
| `gb`     | Toggle the sidebar                                              |
| `gd`     | Toggle the diff panel                                           |
| `gf`     | File picker                                                     |
| `gn`     | New thread                                                      |
| `gr`     | Toggle the right panel                                          |
| `gt`     | Toggle the terminal                                             |

Keys that run a command use your shortcut for it, so a command with no shortcut does nothing.

## In the sidebar

With a sidebar row focused, these keys work like a file tree in Vim. Press `?` to list them.

| Keys        | Action                                                                  |
| ----------- | ----------------------------------------------------------------------- |
| `Enter` `o` | Open the thread and go to the composer                                  |
| `l` `go`    | Open the thread and stay in the sidebar                                 |
| `m`         | Open the row's menu                                                     |
| `x`         | Collapse the section or folder the row is in, or expand a collapsed one |
| `X`         | Collapse everything, or expand everything if it is all collapsed        |
| `I`         | Show or hide Snoozed and Settled                                        |
| `C`         | Show only the row's project                                             |
| `U`         | Reset the filter to all projects, after `C` or `F`                      |
| `F`         | Open the project filter; picking one returns to the list                |
| `1`–`9`     | Open a thread by position, pinned threads first                         |
| `A`         | Widen the sidebar as far as it goes, or restore it                      |
| `gt` `gT`   | Next or previous environment                                            |
