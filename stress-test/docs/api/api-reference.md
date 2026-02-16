# API Reference

Complete API reference for the E-Commerce application.

## Base URL

```
http://localhost:3000/api
```

## Authentication

Most endpoints require authentication using JWT tokens. Include the token in the Authorization header:

```
Authorization: Bearer <token>
```

## Response Format

Success responses:
```json
{
  "success": true,
  "data": { ... }
}
```

Error responses:
```json
{
  "error": "Error message"
}
```

## Endpoints

### Authentication

#### POST /auth/register
Register a new user account.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!",
  "name": "John Doe"
}
```

**Response:** 201 Created
```json
{
  "user": {
    "id": "user_xxx",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "user"
  },
  "tokens": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ..."
  }
}
```

#### POST /auth/login
Login with email and password.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "SecurePass123!"
}
```

**Response:** 200 OK
```json
{
  "user": { ... },
  "tokens": { ... }
}
```

#### POST /auth/logout
Logout current user.

**Headers:** `Authorization: Bearer <token>`

**Response:** 200 OK

#### POST /auth/refresh
Refresh access token using refresh token.

**Request Body:**
```json
{
  "refreshToken": "eyJ..."
}
```

### Products

#### GET /products
Get list of products.

**Query Parameters:**
- `limit` (number): Maximum results (default: 100)
- `offset` (number): Offset for pagination
- `active` (boolean): Filter by active status

**Response:** 200 OK
```json
[
  {
    "id": "prod_xxx",
    "name": "Product Name",
    "description": "...",
    "price": 29.99,
    "sku": "SKU123",
    "categoryId": "cat_xxx",
    "images": ["url"],
    "stock": 100,
    "available": 100,
    "active": true,
    "featured": false
  }
]
```

#### GET /products/:id
Get product by ID.

#### GET /products/search
Search products.

**Query Parameters:**
- `q` (string): Search query
- `limit` (number): Maximum results (default: 50)

#### GET /products/filter
Filter products.

**Query Parameters:**
- `categoryId` (string): Filter by category
- `minPrice` (number): Minimum price
- `maxPrice` (number): Maximum price
- `inStock` (boolean): Only in-stock products
- `featured` (boolean): Only featured products
- `tags` (string): Comma-separated tags
- `page` (number): Page number
- `pageSize` (number): Results per page
- `sortBy` (string): Sort field (name, price, createdAt, stock)
- `sortOrder` (string): Sort direction (asc, desc)

### Cart

#### GET /cart
Get current user's cart.

**Headers:** `Authorization: Bearer <token>` or `X-Session-Id: <session-id>`

**Response:** 200 OK
```json
{
  "id": "cart_xxx",
  "userId": "user_xxx",
  "items": [
    {
      "id": "item_xxx",
      "productId": "prod_xxx",
      "productName": "Product Name",
      "quantity": 2,
      "unitPrice": 29.99,
      "totalPrice": 59.98
    }
  ],
  "subtotal": 59.98,
  "tax": 4.80,
  "shipping": 0,
  "total": 64.78
}
```

#### POST /cart/items
Add item to cart.

**Request Body:**
```json
{
  "productId": "prod_xxx",
  "quantity": 2
}
```

#### PUT /cart/items/:itemId
Update cart item quantity.

**Request Body:**
```json
{
  "quantity": 3
}
```

#### DELETE /cart/items/:itemId
Remove item from cart.

#### DELETE /cart
Clear cart.

#### GET /cart/summary
Get cart summary.

**Query Parameters:**
- `discountCode` (string): Apply discount code

### Orders

#### POST /checkout
Process checkout and create order.

**Headers:** `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "shippingAddress": {
    "firstName": "John",
    "lastName": "Doe",
    "addressLine1": "123 Main St",
    "city": "New York",
    "state": "NY",
    "postalCode": "10001",
    "country": "US",
    "phone": "+1234567890"
  },
  "billingAddress": { ... },
  "paymentMethod": "credit_card",
  "paymentDetails": {
    "cardNumber": "4242424242424242",
    "cardExpiry": "12/25",
    "cardCvv": "123",
    "cardHolder": "John Doe"
  },
  "discountCode": "SAVE10"
}
```

**Response:** 201 Created
```json
{
  "id": "order_xxx",
  "orderNumber": "ORD-XXX-XXX",
  "status": "confirmed",
  "total": 64.78,
  "items": [ ... ]
}
```

#### GET /orders
Get user's orders.

#### GET /orders/:id
Get order by ID.

### Admin

#### GET /admin/dashboard
Get dashboard data.

**Headers:** `Authorization: Bearer <token>` (Admin required)

#### GET /admin/analytics/sales
Get sales metrics.

**Query Parameters:**
- `days` (number): Number of days (default: 30)

#### GET /admin/users
Get all users.

## Status Codes

- 200 OK - Request succeeded
- 201 Created - Resource created
- 400 Bad Request - Invalid request data
- 401 Unauthorized - Authentication required
- 403 Forbidden - Insufficient permissions
- 404 Not Found - Resource not found
- 429 Too Many Requests - Rate limit exceeded
- 500 Internal Server Error - Server error
