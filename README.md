# DCHS Control Objects System

Web system for management, monitoring and administration of control objects for DCHS.

## Technologies

- React + Vite
- Supabase
- PostgreSQL
- CSS

## Features

- Authentication and role system
- Super admin / district admin / junior admin roles
- Large object registry with filtering and sorting
- Object creation and management
- Request system for profile/data changes
- Database integration with Supabase
- Pagination and optimized table rendering

## Roles

### Super Admin
- View all objects
- Add / edit / delete records
- Manage users
- Approve change requests

### District Admin
- View objects in assigned district
- Add new records
- View junior admins

### Junior Admin
- Add new records in assigned district
- View own added records
- Send change requests

## Installation

```bash
npm install
npm run dev