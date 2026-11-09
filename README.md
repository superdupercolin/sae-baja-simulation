# Baja SAE suspension design tool

A browser tool for designing front and rear double A-arm suspensions on Fox Float 3 air shocks. An Express server serves it.

## Run

```sh
npm install
npm start          # http://localhost:3000  (set PORT to change)
npm run dev        # nodemon: restarts the server when server code changes
```

You can also open `dist/index.html` directly in a browser. It is one self-contained file.

## Edit

The front end source is in `src/`. After editing it, rebuild the single-file page:

```sh
npm run build      # python3 build.py -> dist/index.html
```

`dist/index.html` is committed so the server can run without a build step.

See CLAUDE.md for the architecture, conventions and the numbers to check after changes.
