# Flock

https://github.com/user-attachments/assets/c76fe53f-ab14-4f06-8810-f0ced63842fd

**The answer is a flock of real desktop windows.**

Ask a question and the model's [OpenUI Lang](https://www.openui.com/) does not render into a page. Every component becomes its own OS window, and the windows are the controls:

| You do this to a window | It means |
|---|---|
| Drag the small window along its rail window | Set a number (`Slide`) |
| Resize the window | Set a quantity: wider is more (`Stretch`) |
| Click it or bring it to the front | Pick that option (`Pick`) |
| Drop one card on another | Merge them (the model rewrites the program) |
| Close it | Dismiss it, and it stays gone |

Bar charts are made of windows too: each bar is a window whose height is its value, so the chart re-stacks itself on your desktop while you drag.

Built for the [Burn The Chat](https://www.burnthechat.com/) OpenUI buildathon, Wildcard track.

## How it works

- The server streams OpenUI Lang from the OpenUI Gateway. Windows open one by one as statements arrive.
- The model declares `$variables` for the inputs and writes every output as an expression over them. Dragging a window only updates a variable, so the other windows react with no new model call.
- A follow-up ("add flights") or a merge sends the current program back, and the model answers with a patch that is merged statement by statement. Windows that did not change stay where you left them.
- One React tree renders the whole program with `@openuidev/react-lang`. Each component portals itself into its own `BrowserWindow`, so OpenUI state is shared across every window.
- `</>` in the top bar opens the live OpenUI Lang in a window of its own.

Components: `Flock`, `Card` (`Text`, `Stat`, `Line`), `Slide`, `Stretch`, `Bars` (`Bar`), `Pick` (`Option`). See `src/openui/library.tsx`.

## Run it

Needs Node 20+ and an OpenUI Gateway key from [console.thesys.dev/keys](https://console.thesys.dev/keys) (the free `-free` models work).

```sh
npm install
THESYS_API_KEY=sk-th-... npm run api   # model proxy on :8787
npm run dev                            # UI on :5173
npm run app:dev                        # the desktop app
```

No key? `FLOCK_FIXTURE=1 npm run api` replays sample answers.

`npm run dev` alone also works in a browser at `http://localhost:5173`: allow pop-ups for the page and the windows open as browser pop-ups. The desktop app is the real thing: frameless windows with exact sizes.

## Checks

```sh
npm test
npm run build
```
