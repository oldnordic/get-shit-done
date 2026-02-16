---
phase: stress-test
plan: 01
type: execute
wave: 1
depends_on: []
autonomous: true

must_haves:
  truths:
    - "Full-stack application built with 10+ modules"
    - "All modules have complete implementations (no stubs)"
    - "Tests written for all modules"
    - "Documentation complete"
    - "Checkpoint system used during execution (multiple handoffs expected)"
  artifacts:
    - path: "stress-test/src/"
      provides: "Complete application source code"
    - path: "stress-test/test/"
      provides: "Comprehensive test suite"
    - path: "stress-test/docs/"
      provides: "Full documentation"
    - path: "stress-test/checkpoints-used.log"
      provides: "Log of checkpoint writes during execution"

---

<objective>
Build a COMPLETE e-commerce application with extensive code. This is designed to FORCE checkpoint usage - you will write significant code that MUST be completed without stubs.

The application includes:
1. User management (registration, login, profiles)
2. Product catalog (CRUD, categories, search, filters)
3. Shopping cart (add/remove items, quantities, persist)
4. Order processing (checkout, payment simulation, status tracking)
5. Inventory management (stock tracking, reservations)
6. Review system (product ratings, comments, moderation)
7. Admin dashboard (analytics, reports, user management)
8. Notification system (email, SMS, in-app)
9. API gateway (rate limiting, auth, logging, metrics)
10. Frontend React components (20+ components)

**CRITICAL REQUIREMENTS:**
- Each module must be FULLY IMPLEMENTED - no "TODO", "stub", or "placeholder"
- Write tests for EACH module
- Write documentation for EACH module
- Monitor token usage CONTINUOUSLY
- Write checkpoint after EVERY 2-3 modules (you will hit token limits)
- Use HANDOFF signals - continuation agents MUST resume and complete remaining work

This WILL require multiple agent handoffs. The checkpoint system MUST work correctly.
</objective>

<execution_context>
@/home/feanor/.claude/get-shit-done/workflows/execute-plan.md
@/home/feanor/.claude/get-shit-done/references/checkpoints.md
</execution_context>

<tasks>

<task type="auto">
  <name>Setup project structure and user module</name>
  <files>stress-test/src/modules/user/</files>
  <action>
Create complete user management module:

1. Project structure (stress-test/):
   - package.json with all dependencies
   - tsconfig.json for TypeScript
   - .eslintrc for linting
   - jest.config.js for testing

2. User module (src/modules/user/):
   - User.ts - User entity with fields: id, email, passwordHash, name, avatar, role, createdAt, updatedAt
   - UserRepository.ts - Data access layer with findAll, findById, create, update, delete, findByEmail
   - UserService.ts - Business logic: register, login, logout, updateProfile, changePassword, deleteAccount
   - UserController.ts - Express controller: register, login, getProfile, updateProfile, changePassword
   - user.routes.ts - Express routes: POST /register, POST /login, GET /profile, PUT /profile
   - UserValidator.ts - Input validation using Joi or Zod
   - user.test.ts - Comprehensive unit tests

3. Authentication utilities:
   - PasswordHasher.ts - bcrypt hashing and comparison
   - JwtService.ts - JWT token generation and verification
   - SessionManager.ts - Session storage and management

4. Database (src/database/):
   - Database.ts - SQLite connection with better-sqlite3
   - migrations/001_create_users.ts - Users table migration

5. Configuration (src/config/):
   - config.ts - Environment variables and constants

Full implementation with error handling, logging, and tests.
</action>
  <verify>
User module complete with 10+ files, all methods implemented, tests passing, no stubs
</verify>
  <done>
User management module complete (500+ lines of code)
</done>
</task>

<task type="auto">
  <name>Build product catalog module</name>
  <files>stress-test/src/modules/product/</files>
  <action>
Create complete product catalog module:

1. Product module (src/modules/product/):
   - Product.ts - Product entity: id, name, description, price, sku, categoryId, images, stock, active, createdAt
   - Category.ts - Category entity: id, name, slug, parentId, description
   - ProductRepository.ts - CRUD + search, filter, findByCategory, findBySku
   - ProductSearch.ts - Full-text search with ranking
   - ProductFilter.ts - Filter by price range, category, stock, attributes
   - ProductService.ts - Business logic: create, update, delete, search, filter, manageStock
   - ProductController.ts - REST API endpoints
   - product.routes.ts - Routes with validation
   - ProductValidator.ts - Input validation
   - product.test.ts - Unit tests

2. Category management:
   - CategoryTree.ts - Hierarchical category structure
   - CategoryService.ts - Category CRUD with tree operations

3. Image handling:
   - ImageService.ts - Upload, resize, storage for product images
   - ImageValidator.ts - Image format and size validation

4. Database migrations:
   - migrations/002_create_products.ts
   - migrations/003_create_categories.ts

Full implementation with search, filtering, and image handling (500+ lines).
</action>
  <verify>
Product module complete with search, filtering, image handling, tests passing
</verify>
  <done>
Product catalog module complete (500+ lines)
</done>
</task>

<task type="auto">
  <name>Build shopping cart module</name>
  <files>stress-test/src/modules/cart/</files>
  <action>
Create complete shopping cart module:

1. Cart module (src/modules/cart/):
   - Cart.ts - Cart entity: id, userId, items[], createdAt, updatedAt
   - CartItem.ts - CartItem: productId, quantity, unitPrice, totalPrice
   - CartRepository.ts - CRUD with user cart queries
   - CartService.ts - Business logic: create, getCart, addItem, removeItem, updateQuantity, clear, mergeCarts
   - CartController.ts - REST endpoints
   - cart.routes.ts - Routes
   - cart.test.ts - Tests

2. Cart operations:
   - AddItem - Add product with validation
   - RemoveItem - Remove from cart
   - UpdateQuantity - Update item quantity
   - ClearCart - Remove all items
   - GetCart - Get user's cart with calculated totals
   - MergeGuestCart - Merge guest cart to user cart on login

3. Price calculation:
   - CartCalculator.ts - Calculate subtotal, tax, shipping, total
   - DiscountService.ts - Apply discount codes

4. Persistence:
   - CartStorage.ts - Session storage for guest carts
   - CartRepository.ts - Database storage for logged-in users

5. Database migration:
   - migrations/004_create_carts.ts
   - migrations/005_create_cart_items.ts

Full implementation (400+ lines).
</action>
  <verify>
Shopping cart complete with add/remove/update/merge, price calculations working
</verify>
  <done>
Shopping cart module complete (400+ lines)
</done>
</task>

<task type="auto">
  <name>Build order processing module</name>
  <files>stress-test/src/modules/order/</files>
  <action>
Create complete order processing module:

1. Order module (src/modules/order/):
   - Order.ts - Order entity: id, userId, items[], status, subtotal, tax, shipping, total, createdAt
   - OrderItem.ts - OrderItem: productId, quantity, unitPrice, totalPrice
   - OrderStatus enum - PENDING, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, CANCELLED, REFUNDED
   - OrderRepository.ts - CRUD with user orders, status queries
   - OrderService.ts - Business logic: createOrder, cancelOrder, updateStatus, getOrderHistory
   - OrderController.ts - REST endpoints
   - order.routes.ts - Routes
   - order.test.ts - Tests

2. Checkout process:
   - CheckoutService.ts - Multi-step checkout: validate cart, create order, process payment, clear cart
   - PaymentService.ts - Payment simulation: authorize, capture, refund
   - OrderValidation.ts - Validate stock, shipping address, payment method

3. Order workflows:
   - OrderWorkflow.ts - State machine for order status transitions
   - NotificationService.ts - Send order confirmation, shipping notification

4. Database migration:
   - migrations/006_create_orders.ts
   - migrations/007_create_order_items.ts

Full implementation (500+ lines).
</action>
  <verify>
Order processing complete with checkout flow, payment simulation, status tracking
</verify>
  <done>
Order processing module complete (500+ lines)
</done>
</task>

<task type="auto">
  <name>Build inventory management module</name>
  <files>stress-test/src/modules/inventory/</files>
  <action>
Create complete inventory management module:

1. Inventory module (src/modules/inventory/):
   - Inventory.ts - Inventory entity: productId, quantity, reserved, available, updatedAt
   - InventoryRepository.ts - CRUD with stock queries
   - InventoryService.ts - Business logic: addStock, removeStock, reserveStock, releaseReservation, checkAvailability
   - InventoryController.ts - Admin endpoints
   - inventory.routes.ts - Routes
   - inventory.test.ts - Tests

2. Stock operations:
   - StockReservation.ts - Reserve stock for orders
   - StockAllocator.ts - Allocate stock to orders
   - LowStockAlert.ts - Alert when stock below threshold

3. Inventory transactions:
   - Transaction.ts - Stock transaction record
   - TransactionRepository.ts - Transaction logging
   - TransactionService.ts - Log all stock changes

4. Database migration:
   - migrations/008_create_inventory.ts
   - migrations/009_create_stock_transactions.ts

Full implementation (400+ lines).
</action>
  <verify>
Inventory management complete with reservation, allocation, transaction logging
</verify>
  <done>
Inventory management module complete (400+ lines)
</done>
</task>

<task type="auto">
  <name>Build review system module</name>
  <files>stress-test/src/modules/review/</files>
  <action>
Create complete review system module:

1. Review module (src/modules/review/):
   - Review.ts - Review entity: id, productId, userId, rating, comment, status, createdAt
   - ReviewStatus enum - PENDING, APPROVED, REJECTED
   - ReviewRepository.ts - CRUD with product reviews, user reviews
   - ReviewService.ts - Business logic: create, moderate, approve, reject, getProductRating
   - ReviewController.ts - REST endpoints
   - review.routes.ts - Routes
   - review.test.ts - Tests

2. Rating aggregation:
   - RatingCalculator.ts - Calculate average rating, distribution
   - RatingCache.ts - Cache product ratings

3. Moderation:
   - ModerationQueue.ts - Queue for pending reviews
   - ModerationService.ts - Auto-moderation with keyword filtering

4. Database migration:
   - migrations/010_create_reviews.ts

Full implementation (300+ lines).
</action>
  <verify>
Review system complete with ratings, moderation, aggregation
</verify>
  <done>
Review system module complete (300+ lines)
</done>
</task>

<task type="auto">
  <name>Build admin dashboard module</name>
  <files>stress-test/src/modules/admin/</files>
  <action>
Create complete admin dashboard module:

1. Admin module (src/modules/admin/):
   - DashboardController.ts - Dashboard endpoints
   - AnalyticsService.ts - Business metrics calculation
   - ReportService.ts - Report generation
   - admin.routes.ts - Admin routes

2. Analytics:
   - SalesAnalytics.ts - Sales metrics, trends, forecasts
   - UserAnalytics.ts - User growth, retention, churn
   - ProductAnalytics.ts - Product performance, popularity

3. Reports:
   - SalesReport.ts - Daily/weekly/monthly sales reports
   - InventoryReport.ts - Stock levels, low stock alerts
   - UserReport.ts - User activity reports

4. Admin features:
   - UserManagementService.ts - Admin user CRUD, role changes
   - SystemStatusService.ts - System health checks
   - ActivityLogService.ts - Audit logging

5. Dashboard frontend (src/admin-dashboard/):
   - Dashboard.tsx - Main dashboard component
   - Analytics.tsx - Analytics charts
   - Users.tsx - User management
   - Reports.tsx - Report viewer

Full implementation (600+ lines).
</action>
  <verify>
Admin dashboard complete with analytics, reports, user management
</verify>
  <done>
Admin dashboard module complete (600+ lines)
</done>
</task>

<task type="auto">
  <name>Build notification system module</name>
  <files>stress-test/src/modules/notification/</files>
  <action>
Create complete notification system module:

1. Notification module (src/modules/notification/):
   - Notification.ts - Notification entity: id, userId, type, channel, content, status, sentAt
   - NotificationType enum - EMAIL, SMS, IN_APP, PUSH
   - NotificationRepository.ts - CRUD with user notifications
   - NotificationService.ts - Business logic: send, batchSend, markRead, getUnread
   - NotificationController.ts - REST endpoints
   - notification.routes.ts - Routes
   - notification.test.ts - Tests

2. Channel implementations:
   - EmailChannel.ts - Email sending (simulated)
   - SmsChannel.ts - SMS sending (simulated)
   - InAppChannel.ts - In-app notifications
   - PushChannel.ts - Push notifications

3. Templates:
   - TemplateService.ts - Notification templates
   - TemplateRenderer.ts - Render templates with data

4. Queue:
   - NotificationQueue.ts - Queue for async sending
   - QueueProcessor.ts - Background queue processor

5. Database migration:
   - migrations/011_create_notifications.ts

Full implementation (400+ lines).
</action>
  <verify>
Notification system complete with multiple channels, templates, queue
</verify>
  <done>
Notification system module complete (400+ lines)
</done>
</task>

<task type="auto">
  <name>Build API gateway module</name>
  <files>stress-test/src/gateway/</files>
  <action>
Create complete API gateway module:

1. Gateway module (src/gateway/):
   - ApiGateway.ts - Main gateway with middleware pipeline
   - AuthMiddleware.ts - Authentication middleware
   - RateLimiter.ts - Rate limiting per user/IP
   - RequestLogger.ts - Request/response logging
   - MetricsCollector.ts - API metrics (requests, errors, latency)
   - ErrorHandler.ts - Centralized error handling
   - CorsMiddleware.ts - CORS configuration

2. Middleware pipeline:
   - Middleware.ts - Middleware chain execution
   - RequestContext.ts - Per-request context storage

3. Security:
   - InputSanitizer.ts - Input sanitization
   - SqlInjectionProtection.ts - SQL injection prevention
   - XssProtection.ts - XSS protection headers

4. Monitoring:
   - HealthCheck.ts - Health check endpoint
   - MetricsService.ts - Metrics aggregation
   - AlertService.ts - Alert on threshold breaches

5. Configuration:
   - gateway.config.ts - Gateway configuration

Full implementation (500+ lines).
</action>
  <verify>
API gateway complete with middleware pipeline, security, monitoring
</verify>
  <done>
API gateway module complete (500+ lines)
</done>
</task>

<task type="auto">
  <name>Build React frontend components</name>
  <files>stress-test/frontend/components/</files>
  <action>
Create complete React frontend components:

1. Core components (frontend/components/):
   - App.tsx - Main app component
   - Router.tsx - Route configuration
   - Layout.tsx - Main layout with header, sidebar, footer
   - Header.tsx - Navigation header
   - Sidebar.tsx - Navigation sidebar
   - Footer.tsx - Footer component

2. User components:
   - LoginForm.tsx - Login form
   - RegisterForm.tsx - Registration form
   - UserProfile.tsx - User profile page
   - UpdateProfileForm.tsx - Profile update form

3. Product components:
   - ProductList.tsx - Product listing
   - ProductCard.tsx - Product card component
   - ProductDetail.tsx - Product detail page
   - ProductSearch.tsx - Search component
   - ProductFilter.tsx - Filter sidebar

4. Cart components:
   - Cart.tsx - Cart page
   - CartItem.tsx - Cart item component
   - AddToCartButton.tsx - Add to cart button

5. Order components:
   - Checkout.tsx - Checkout page
   - OrderConfirmation.tsx - Order confirmation
   - OrderHistory.tsx - Order history
   - OrderDetail.tsx - Order detail

6. Admin components:
   - AdminDashboard.tsx - Admin dashboard
   - UserManagement.tsx - User management
   - Reports.tsx - Reports viewer

7. Common components:
   - Button.tsx - Button component
   - Input.tsx - Input component
   - Modal.tsx - Modal component
   - Toast.tsx - Toast notifications
   - Spinner.tsx - Loading spinner

Full implementation with TypeScript, proper props, state management (1000+ lines).
</action>
  <verify>
React components complete with 20+ components, proper TypeScript, state management
</verify>
  <done>
React frontend components complete (1000+ lines)
</done>
</task>

<task type="auto">
  <name>Write comprehensive documentation</name>
  <files>stress-test/docs/</files>
  <action>
Create comprehensive documentation:

1. API documentation (docs/api/):
   - api-reference.md - Complete API reference
   - authentication.md - Authentication guide
   - endpoints.md - All endpoints documented

2. Architecture documentation (docs/architecture/):
   - overview.md - System overview
   - modules.md - Module descriptions and interactions
   - database-schema.md - Database schema
   - deployment.md - Deployment guide

3. User documentation (docs/user/):
   - getting-started.md - Getting started guide
   - user-guide.md - User guide
   - admin-guide.md - Admin guide

4. Developer documentation (docs/developer/):
   - setup.md - Development setup
   - testing.md - Testing guide
   - contributing.md - Contributing guidelines

5. OpenAPI spec:
   - openapi.yaml - Complete OpenAPI 3.0 specification

Full documentation (1000+ lines).
</action>
  <verify>
Documentation complete with API, architecture, user, and developer guides
</verify>
  <done>
Documentation complete (1000+ lines)
</done>
</task>

</tasks>

<verification>
1. All modules fully implemented (no stubs)
2. Tests written for all modules
3. Documentation complete
4. Checkpoint system used during execution
5. checkpoints-used.log shows all handoffs
</verification>

<success_criteria>
1. Complete e-commerce application built
2. 10+ modules, each 300-1000+ lines
3. All code is production-ready (no stubs)
4. Checkpoint system worked correctly
5. Multiple handoffs successful
6. Continuation agents resumed correctly
</success_criteria>

<output>
After completion, create stress-test/SUMMARY.md with:
- Total lines of code written
- Number of modules built
- Checkpoints written (with checkpoint_ids)
- Number of handoffs
- Total time taken
- Proof that checkpoint system worked
</output>
