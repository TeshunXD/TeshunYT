# Deep Vesper (Godot 4.7)

An original open-world underwater survival game. Swim, scan, craft, build habitats, pilot subs, and find out what is singing at the bottom of the trench.

## Play / build
- Open the folder in **Godot 4.7** and press Play (main scene `main.tscn`).
- Windows: *Project → Export → Windows* gives one self-contained `build/windows/DeepVesper.exe` (the .pck is embedded).
  Add that exe to a game launcher as a normal game.
- Web: the *Web* preset (no threads, so no special server headers) gives `build/web/index.html`. Serve the folder over HTTP.
  `index.wasm` is about 39 MB, which is over Cloudflare Pages' 25 MiB per-file limit, so host it somewhere that allows larger files.

## Tests
```
godot --headless --path . --import
xvfb-run -a godot --path . --rendering-driver opengl3 res://tests/play_test.tscn   # scripted play-through, screenshots in tests/out/
```

See `FEATURES.md` for the checklist and `DEVLOG.md` for status and architecture.
