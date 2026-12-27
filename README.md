# Aziz Bazar (Laravel + MySQL, self-hosted)

Migration of AzizBazar.com from the old hosted (Supabase) setup to a self-hosted Laravel + MySQL backend.
The live site keeps running on the old stack until the final cut-over.

- `frontend/` – React/Vite storefront, admin and reseller UI (copy of the current site; API layer will be switched to Laravel)
- `backend/`  – Laravel API (MySQL)
- `deploy/`   – server setup and deployment scripts

**This repository is public: never commit data, database dumps, `.env` files or keys.**
