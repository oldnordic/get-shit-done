---
phase: test
plan: 01
type: execute
wave: 1
depends_on: []
autonomous: true

must_haves:
  truths:
    - "Multi-file service created with proper error handling"
    - "Database migrations implemented and tested"
    - "API endpoints documented with OpenAPI spec"
    - "Authentication middleware integrated"
    - "Unit tests written for all modules"
  artifacts:
    - path: "test-output/user-service.js"
      provides: "User service with CRUD operations"
      min_lines: 150
    - path: "test-output/database/migrations/"
      provides: "Database migration files"
    - path: "test-output/api/routes.js"
      provides: "Express route definitions"
    - path: "test-output/middleware/auth.js"
      provides: "JWT authentication middleware"
    - path: "test-output/test/unit/user.test.js"
      provides: "Unit tests for user service"

---

<objective>
Build a complete user authentication service with database migrations, API routes, middleware, and tests.

This is a LONG-RUNNING task designed to trigger checkpoint behavior. You will:
1. Create database schema with migrations
2. Implement user service with full CRUD
3. Build authentication middleware (JWT)
4. Create REST API routes
5. Write comprehensive unit tests
6. Generate OpenAPI documentation

**IMPORTANT**: Monitor your token usage. After completing 2-3 major components, you MUST write a checkpoint before continuing.
</objective>

<execution_context>
@/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
</execution_context>

<tasks>

<task type="auto">
  <name>Create database schema and migrations</name>
  <files>test-output/database/migrations/</files>
  <action>
Create a complete database migration system:

1. Create migration system (test-output/database/migrate.js):
   - up() and down() functions for each migration
   - Migration tracking table
   - CLI interface: node migrate.js up|down|status

2. Migration files (in test-output/database/migrations/):
   - 001_create_users_table.js: users table with id, email, password_hash, created_at, updated_at
   - 002_create_sessions_table.js: sessions table with id, user_id, token, expires_at
   - 003_create_password_resets_table.js: password_resets with id, user_id, token, expires_at, used
   - 004_add_user_indexes.js: indexes on email, session tokens

3. Schema file (test-output/database/schema.sql):
   - Complete SQL schema with all tables
   - Foreign key relationships
   - Constraints and indexes

4. Database connection (test-output/database/connection.js):
   - SQLite connection with better-sqlite3
   - Connection pooling configuration
   - Query helper functions

Each migration should be reversible (implement both up() and down()).
</action>
  <verify>
All migration files exist with up/down functions, migrate.js runs without errors, schema.sql is valid SQL
</verify>
  <done>
Database migration system complete with 4 migrations
</done>
</task>

<task type="auto">
  <name>Implement user service with CRUD operations</name>
  <files>test-output/user-service.js</files>
  <action>
Create comprehensive user service (test-output/user-service.js):

1. UserService class with:
   - constructor(database) - store db connection
   - async create(email, password, userData) - create new user with password hashing
   - async findById(id) - find user by ID
   - async findByEmail(email) - find user by email (for auth)
   - async update(id, updates) - update user fields
   - async delete(id) - soft delete user
   - async list(filters) - list users with pagination
   - async changePassword(id, oldPassword, newPassword) - password change
   - async verifyPassword(email, password) - verify credentials

2. Password utilities:
   - hashPassword(password) using bcrypt
   - comparePassword(password, hash) using bcrypt.compare
   - generateResetToken() - crypto.randomBytes
   - validateEmail(email) - email format validation

3. Error handling:
   - UserNotFoundError for missing users
   - DuplicateUserError for existing emails
   - InvalidPasswordError for wrong credentials
   - ValidationError for invalid input

4. Transaction support for multi-step operations
</action>
  <verify>
UserService class exists with all 8 methods, password hashing uses bcrypt, all error types defined, transactions implemented
</verify>
  <done>
User service complete with CRUD, password management, and error handling
</done>
</task>

<task type="auto">
  <name>Build JWT authentication middleware</name>
  <files>test-output/middleware/auth.js</files>
  <action>
Create JWT authentication middleware (test-output/middleware/auth.js):

1. JWT utilities:
   - generateToken(user) - create JWT with user ID and expiry
   - verifyToken(token) - verify JWT and return payload
   - refreshToken(oldToken) - generate new token from valid old one

2. Middleware functions:
   - authenticate(req, res, next) - verify JWT from Authorization header
   - optionalAuth(req, res, next) - optional authentication (no error if missing)
   - requireRole(role) - role-based access control wrapper

3. Session management:
   - createSession(userId) - create session record in database
   - invalidateSession(token) - mark session as invalid
   - invalidateAllUserSessions(userId) - logout from all devices

4. Error handling:
   - UnauthorizedError for missing/invalid tokens
   - ForbiddenError for insufficient permissions
   - TokenExpiredError for expired tokens

5. Token configuration:
   - Access token expiry: 15 minutes
   - Refresh token expiry: 7 days
   - Token secret from environment variable

Use jsonwebtoken library for JWT operations.
</action>
  <verify>
All middleware functions exist, JWT operations use jsonwebtoken, session management integrates with database, proper error handling
</verify>
  <done>
Authentication middleware complete with JWT and session management
</done>
</task>

<task type="auto">
  <name>Create REST API routes</name>
  <files>test-output/api/routes.js</files>
  <action>
Create Express REST API routes (test-output/api/routes.js):

1. User routes:
   - POST /users/register - Register new user
   - POST /users/login - Login with email/password
   - POST /users/logout - Logout (invalidate session)
   - POST /users/refresh - Refresh access token
   - GET /users/me - Get current user profile
   - PUT /users/me - Update current user
   - POST /users/password/change - Change password
   - POST /users/password/reset - Request password reset
   - POST /users/password/reset/confirm - Confirm password reset

2. Admin routes (require admin role):
   - GET /admin/users - List all users with pagination
   - GET /admin/users/:id - Get any user by ID
   - DELETE /admin/users/:id - Delete any user
   - PUT /admin/users/:id/role - Change user role

3. Route validation:
   - Input validation using express-validator or joi
   - Sanitize user inputs
   - Rate limiting for auth endpoints

4. Response formatting:
   - Consistent JSON response format
   - Proper HTTP status codes
   - Error message formatting

5. Request logging middleware
</action>
  <verify>
All routes defined with proper HTTP methods, input validation present, authentication middleware applied, error handling implemented
</verify>
  <done>
REST API routes complete with validation, auth, and error handling
</done>
</task>

<task type="auto">
  <name>Write comprehensive unit tests</name>
  <files>test-output/test/unit/user.test.js</files>
  <action>
Create comprehensive unit tests (test-output/test/unit/user.test.js and others):

1. User service tests:
   - create() with valid data
   - create() fails for duplicate email
   - create() hashes password correctly
   - findByEmail() returns user
   - verifyPassword() succeeds with correct password
   - verifyPassword() fails with wrong password
   - update() modifies user fields
   - delete() soft deletes user

2. Authentication tests:
   - generateToken() creates valid JWT
   - verifyToken() decodes valid token
   - verifyToken() rejects invalid token
   - verifyToken() rejects expired token
   - authenticate() middleware passes with valid token
   - authenticate() middleware fails without token

3. Route tests:
   - POST /users/register creates user
   - POST /users/login returns token
   - POST /users/login fails with wrong password
   - GET /users/me requires authentication
   - PUT /users/me updates user

4. Database tests:
   - Migration up() creates tables
   - Migration down() drops tables
   - Schema is valid

Use a test framework (Jest, Mocha, or Node's built-in test runner).
Mock external dependencies.
Test both success and failure paths.
</action>
  <verify>
Unit tests exist for all modules, tests cover both success and failure cases, mocked dependencies, tests can run with npm test
</verify>
  <done>
Comprehensive unit tests written with >80% coverage
</done>
</task>

<task type="auto">
  <name>Generate OpenAPI documentation</name>
  <files>test-output/api/openapi.yaml</files>
  <action>
Create OpenAPI 3.0 specification (test-output/api/openapi.yaml):

1. API metadata:
   - Title: User Authentication API
   - Version: 1.0.0
   - Description: Complete user authentication and management API
   - Servers: http://localhost:3000

2. Security schemes:
   - BearerAuth (JWT)
   - ApiKeyAuth (for admin routes)

3. Paths for all routes:
   - /users/register (POST)
   - /users/login (POST)
   - /users/logout (POST)
   - /users/refresh (POST)
   - /users/me (GET, PUT)
   - /users/password/change (POST)
   - /users/password/reset (POST)
   - /admin/users (GET)
   - /admin/users/:id (GET, DELETE)

4. Components:
   - schemas: User, LoginRequest, RegisterRequest, ErrorResponse
   - responses: Unauthorized, NotFound, ValidationError

5. Tag endpoints by resource: users, admin

Follow OpenAPI 3.0 specification format.
</action>
  <verify>
openapi.yaml is valid OpenAPI 3.0, all paths documented, schemas defined for all request/response bodies
</verify>
  <done>
OpenAPI documentation complete and valid
</done>
</task>

</tasks>

<verification>
1. All files created in test-output/ directory
2. Database migrations run successfully
3. UserService has all CRUD methods
4. Authentication middleware works with JWT
5. API routes are functional
6. Unit tests pass with >80% coverage
7. OpenAPI spec is valid
8. Checkpoints were written during execution (proof of checkpoint system usage)
</verification>

<success_criteria>
1. Complete user authentication service built
2. Checkpoint system used during execution (agent wrote checkpoints when needed)
3. No "stub" or "deferred" implementations
4. All code is complete and working
5. Tests pass
</success_criteria>

<output>
After completion, create test-output/SUMMARY.md with:
- What was built
- Checkpoints written during execution (with checkpoint_ids)
- Total time taken
- Any deviations from plan
</output>
