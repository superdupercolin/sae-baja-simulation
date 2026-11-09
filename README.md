# Baja SAE suspension design tool

A browser tool for designing front and rear double A-arm suspensions on Fox Float 3 air shocks. React front end (Vite), served by Express.

## Run

```sh
npm install
npm run dev        # http://localhost:3000, React hot reload; nodemon restarts the server when server code changes
npm test           # default-design results (node:test)
npm run build      # Vite build -> dist/
npm start          # production: serves dist/ (build first). Set PORT to change the port.
```

See CLAUDE.md for the architecture, conventions and the numbers to check after changes.
