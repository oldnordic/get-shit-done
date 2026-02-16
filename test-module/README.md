# Test Module

A comprehensive test module demonstrating service, repository, and controller patterns with full test coverage.

## Structure

```
test-module/
├── service.js       # Business logic layer (423 lines)
├── repository.js    # Data access layer (561 lines)
├── controller.js    # HTTP request handling (695 lines)
├── errors.js        # Custom error classes (140 lines)
├── logger.js        # Logging utility (209 lines)
├── test/            # Comprehensive test suite
│   ├── service.test.js
│   ├── repository.test.js
│   ├── controller.test.js
│   ├── errors.test.js
│   └── logger.test.js
├── package.json     # Jest configuration
└── README.md        # This file
```

## Running Tests

```bash
# Install dependencies
npm install

# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with verbose output
npm run test:verbose
```

## Architecture

### Service Layer
- CRUD operations with validation
- Transaction support
- Error handling
- Input sanitization

### Repository Layer
- SQLite database with better-sqlite3
- Connection pooling
- Transaction support
- Pagination and filtering
- Full-text search

### Controller Layer
- Express route handlers
- Request validation middleware
- Error handling middleware
- Rate limiting
- CORS support
- Health check endpoint

## Coverage

Tests target 80%+ coverage across all modules:

- Service: Input validation, CRUD operations, transactions
- Repository: Database operations, transactions, error handling
- Controller: Route handlers, middleware, error responses
- Errors: All error types and serialization
- Logger: Log levels, file/console output, child loggers
