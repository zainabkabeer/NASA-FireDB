# NASA-FireDB Frontend

React + Vite single-page dashboard for the NASA-FireDB project. See the repository root [`README.md`](../README.md) for project purpose, architecture, database setup, environment variables, and benchmark documentation.

## Local commands

Run from this `frontend` directory. The API base URL comes from `VITE_API_URL` in the repository-root `.env` (default `http://127.0.0.1:8000`); Vite is configured to read environment files from the repository root.

```powershell
npm install
npm run dev
npm run lint
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

The default development server runs at `http://localhost:5173/` and the preview server at `http://127.0.0.1:4173/` when started with the command above.
