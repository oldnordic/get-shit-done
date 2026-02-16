# Getting Started

## Prerequisites

- Node.js 18+ and npm/yarn
- TypeScript 5+
- Git

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd stress-test
```

2. Install dependencies:
```bash
npm install
```

3. Create environment file:
```bash
cp .env.example .env
```

4. Edit `.env` with your configuration:
```env
PORT=3000
NODE_ENV=development
DATABASE_PATH=./data/ecommerce.db
JWT_SECRET=your-secret-key-here
```

5. Build the project:
```bash
npm run build
```

6. Run database migrations:
```bash
npm run migrate
```

7. Start the server:
```bash
npm start
```

The API will be available at `http://localhost:3000`

## Development

Run in development mode with hot reload:
```bash
npm run dev
```

## Testing

Run tests:
```bash
npm test
```

Run tests with coverage:
```bash
npm test -- --coverage
```

## Project Structure

```
stress-test/
├── src/
│   ├── modules/         # Business modules
│   │   ├── user/        # User management
│   │   ├── product/     # Product catalog
│   │   ├── cart/        # Shopping cart
│   │   ├── order/       # Order processing
│   │   ├── inventory/   # Inventory management
│   │   ├── review/      # Review system
│   │   ├── admin/       # Admin dashboard
│   │   └── notification/ # Notifications
│   ├── gateway/         # API gateway
│   ├── middleware/      # Express middleware
│   ├── utils/           # Utility functions
│   ├── database/        # Database layer
│   └── config/          # Configuration
├── frontend/            # React components
│   └── components/
├── test/                # Test files
├── docs/                # Documentation
└── package.json
```

## Default Credentials

After first run, create an admin user:
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "admin@example.com",
    "password": "Admin123!",
    "name": "Admin User"
  }'
```

Then manually set the role to 'admin' in the database.
