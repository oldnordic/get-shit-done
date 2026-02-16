# System Architecture

## Overview

The E-Commerce application is built with a modular, layered architecture using TypeScript, Express, and SQLite.

## Technology Stack

- **Backend:** Node.js with TypeScript
- **Framework:** Express.js
- **Database:** SQLite with better-sqlite3
- **Authentication:** JWT (JSON Web Tokens)
- **Validation:** Joi
- **Frontend:** React with TypeScript

## Architecture Pattern

The application follows a layered architecture pattern:

```
┌─────────────────────────────────────────┐
│          Frontend (React)               │
├─────────────────────────────────────────┤
│         API Gateway Layer               │
│  (Auth, Rate Limiting, Logging, Metrics)│
├─────────────────────────────────────────┤
│          Controller Layer                │
│     (HTTP Request/Response Handling)    │
├─────────────────────────────────────────┤
│          Service Layer                  │
│         (Business Logic)                │
├─────────────────────────────────────────┤
│          Repository Layer               │
│         (Data Access)                  │
├─────────────────────────────────────────┤
│          Database (SQLite)              │
└─────────────────────────────────────────┘
```

## Module Structure

### Core Modules

1. **User Management** (`src/modules/user/`)
   - Registration, login, profile management
   - JWT authentication
   - Role-based access control

2. **Product Catalog** (`src/modules/product/`)
   - Product CRUD operations
   - Category management
   - Search and filtering
   - Image handling

3. **Shopping Cart** (`src/modules/cart/`)
   - Cart management
   - Item manipulation
   - Guest cart support
   - Price calculation

4. **Order Processing** (`src/modules/order/`)
   - Checkout flow
   - Payment simulation
   - Order status tracking
   - Refund processing

5. **Inventory Management** (`src/modules/inventory/`)
   - Stock tracking
   - Reservation system
   - Low stock alerts
   - Transaction logging

6. **Review System** (`src/modules/review/`)
   - Product reviews
   - Rating aggregation
   - Moderation queue

7. **Admin Dashboard** (`src/modules/admin/`)
   - Analytics
   - User management
   - System health monitoring

8. **Notification System** (`src/modules/notification/`)
   - Email notifications
   - SMS notifications
   - In-app notifications
   - Push notifications

9. **API Gateway** (`src/gateway/`)
   - Authentication middleware
   - Rate limiting
   - Request logging
   - Error handling
   - Metrics collection

### Database Schema

The database uses the following tables:

- `users` - User accounts
- `categories` - Product categories
- `products` - Product catalog
- `carts` - Shopping carts
- `cart_items` - Cart items
- `orders` - Orders
- `order_items` - Order line items
- `inventory` - Inventory tracking
- `stock_transactions` - Stock transaction history
- `stock_reservations` - Stock reservations
- `reviews` - Product reviews

## Data Flow

1. **User Request** → API Gateway
2. **Gateway** → Authentication & Rate Limiting
3. **Controller** → Request Validation
4. **Service** → Business Logic
5. **Repository** → Database Operations
6. **Response** → Client

## Security Considerations

- Password hashing with bcrypt
- JWT token authentication
- Role-based access control
- Input validation with Joi
- SQL injection prevention (parameterized queries)
- Rate limiting per user/IP
- CORS configuration

## Scalability

- Modular architecture allows independent scaling
- Repository pattern enables database abstraction
- Service layer can be extracted to microservices
- Stateless authentication with JWT
- In-memory caching for frequently accessed data

## Deployment

The application is designed for:
- Containerized deployment (Docker)
- Horizontal scaling with load balancer
- Database replication for read operations
- CDN for static assets
- Managed database service for production
