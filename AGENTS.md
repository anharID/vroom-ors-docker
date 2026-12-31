# Repository Guidelines

## Project Structure

- `docker-compose.yml` defines the frontend, ORS, and VROOM services and their shared network.
- `frontend/src/` holds the React, TypeScript, and Leaflet UI, styles, and Indonesian API guide. `frontend/server.mjs` serves the Vite build and proxies requests to the two routing services.
- `ors-docker/config/ors-config.yml` configures ORS and its routing graph. `vroom-conf/config.yml` configures VROOM and its ORS connection. `.documentations/` contains API notes and a Postman collection.
- Keep OSM extracts, generated graphs, logs, caches, and frontend build output out of commits. Use the configured paths for local datasets.

## Build and Run

- `docker compose up -d --build` builds the frontend and starts all three services. Open `http://localhost:5173` and wait for the ORS graph to report ready.
- `docker compose config --services` validates the resolved service list. `docker compose logs -f ors-app vroom frontend` shows startup and request errors.
- `npm --prefix frontend ci` installs dependencies from the lockfile. `npm --prefix frontend run build` runs the TypeScript check and bundles the UI. With ORS and VROOM already running on their host ports, `npm --prefix frontend start` serves the built frontend locally.

## Coding Style

Use two-space indentation. Follow the existing TypeScript and React conventions. Use PascalCase for components, camelCase for functions and variables, and explicit types for shared data. Keep API coordinates in `[longitude, latitude]` order. Preserve raw response bodies for downloads and use Indonesian for UI text. The frontend has no configured formatter or linter.

## Verification and Pull Requests

There is no checked-in automated test suite. For API or UI changes, run the frontend build and test the affected workflow against the Compose stack. Check both a successful request and a relevant failure, such as an empty Export area or an invalid VROOM profile.

Git history uses short, descriptive subjects such as “Update Java memory settings and adjust ORS configuration file paths.” In pull requests, summarize the change, link related issues when available, and record verification steps. Include screenshots for visible UI changes.
