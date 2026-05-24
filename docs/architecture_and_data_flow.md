# Architecture and Data Flow

This document details the software architecture, tech stack, data models, and flow of control/data within the Genie Home Services application.

## Tech Stack Overview

Genie is built on the **MERN** stack:
- **Frontend**: React.js (Vite build system), Tailwind CSS, Framer Motion, Recharts.
- **Backend**: Node.js, Express.js.
- **Database**: MongoDB (via Mongoose ODM).
- **Integrations**: Razorpay Payment Gateway, Google Maps / Places API.

---

## System Architecture Diagram

```mermaid
graph TD
    subgraph "Client (React SPA)"
        UI[React components / Views]
        AuthCtx[AuthContext]
        CartCtx[CartContext]
        PortalCtx[PortalContext]
    end

    subgraph "Backend API (Express / Node.js)"
        Server[server.js Entrypoint]
        Routes[Express Routers]
        Middlewares[Auth & Verify Middlewares]
    end

    subgraph "Database & Payments"
        DB[(MongoDB Database)]
        Razorpay[Razorpay Gateway]
    end

    UI -->|API Requests / Axios| Server
    Server --> Routes
    Routes --> Middlewares
    Routes --> DB
    UI -->|Payment Checkout SDK| Razorpay
    Routes -->|Order Verification| Razorpay
```

---

## Mongoose Data Models & Schema Definitions

The application uses four main collections: `users`, `services`, `servicedetails`, and `payments`.

### 1. User Model (`User.js`)
Represents customers and administrators. It also stores the customer's active shopping cart items.

```javascript
const cartItemSchema = new mongoose.Schema({
    service: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ServiceDetail",
        required: true,
    },
    quantity: {
        type: Number,
        required: true,
        default: 1,
    },
    category: { type: String },
    type: { type: String },
    title: { type: String },
    image: { type: String },
    time: { type: String },
    OurPrice: { type: Number, required: true, min: 0 },
    MRP: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    description: [String],
});

const UserSchema = new mongoose.Schema({
    first_name: { type: String, required: true, trim: true },
    last_name: { type: String, required: true, trim: true },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
    },
    phone: { type: String, required: true, unique: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: { type: String, default: "user" }, // "user" or "admin"
    cart: { type: [cartItemSchema], default: [] },
    createdAt: { type: Date, default: Date.now },
});
```
*Note*: A Mongoose pre-save hook automatically hashes passwords using `bcryptjs` (10 rounds) before they are written to the database.

---

### 2. Service Model (`Service.js`)
Represents high-level service offerings on the landing page and holds structural catalog definitions.

```javascript
const serviceDetailSchema = new mongoose.Schema({
    title: String,
    price: Number,
    description: String,
    image: String,
    time: String,
    MRP: String,
    category: String,
    type: String
});

const ServiceSchema = new mongoose.Schema({
    serviceName: { type: String, required: true, trim: true },
    serviceImage: { type: String, required: true },
    order: { type: Number, required: true },
    subcategories: {
        type: Map,
        of: {
            image: String,
            serviceTypes: {
                type: Map,
                of: {
                    image: String,
                    categories: [{
                        name: String,
                        categoryImage: String,
                        services: [serviceDetailSchema]
                    }]
                }
            },
            categories: [{
                name: String,
                categoryImage: String,
                services: [serviceDetailSchema]
            }]
        }
    }
});
```

---

### 3. Service Detail Model (`ServiceDetail.js`)
Stores the dynamic nested hierarchy of individual catalog entries.

```javascript
const serviceSchema = new mongoose.Schema({
    title: String,
    image: String,
    time: String,
    OurPrice: String,
    MRP: String,
    description: [String],
});

const categorySchema = new mongoose.Schema({
    name: String,
    categoryImage: String,
    services: [serviceSchema],
});

const subcategorySchema = new mongoose.Schema({
    image: String,
    serviceTypes: {
        type: Map,
        of: {
            image: String,
            categories: [categorySchema],
        },
        required: false,
    },
    categories: {
        type: [categorySchema],
        required: false,
    },
});

const ServiceDetailSchema = new mongoose.Schema({
    serviceName: String,
    subcategories: {
        type: Map,
        of: subcategorySchema,
        required: false,
    },
    services: {
        type: [serviceSchema],
        required: false,
    },
});
```

---

### 4. Payment Model (`Payment.js`)
Used to track booked services and financial transactions verified by Razorpay.

```javascript
const paymentSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String, unique: true, sparse: true },
    amount: { type: Number, required: true },
    currency: { type: String, required: true, default: "INR" },
    status: {
        type: String,
        enum: ['SERVICE_BOOKED', 'PROVIDER_ASSIGNED', 'SERVICE_COMPLETED'],
        default: 'SERVICE_BOOKED'
    },
    method: { type: String },
    failureReason: { type: String },
    items: [
        {
            serviceId: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceDetail", required: true },
            image: String,
            title: String,
            quantity: Number,
            price: Number,
            total: Number,
        },
    ],
    summary: {
        subtotal: Number,
        tax: Number,
        total: Number,
        itemCount: Number,
    },
    customerDetails: {
        name: String,
        email: String,
        phone: String,
    },
    attempts: { type: Number },
    lastAttemptAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
});
```

---

## Razorpay Checkout & Verification Flow

The transaction and order workflow executes in a secure double-handshake style:

```mermaid
sequenceDiagram
    autonumber
    participant Client as Frontend (Cart.jsx)
    participant Server as Backend API (razorpay.js)
    participant Razorpay as Razorpay SDK/Gateway
    participant DB as MongoDB (Payments)

    Client->>Server: POST /api/razorpay/create-order (amount, currency, items...)
    Server->>Razorpay: razorpay.orders.create(options)
    Razorpay-->>Server: Return order object (id, amount, status...)
    Server-->>Client: Return order payload to frontend
    Client->>Razorpay: Open Razorpay checkout modal (new window.Razorpay(options))
    Note over Client,Razorpay: User completes payment inside modal
    Razorpay-->>Client: Return signature, paymentId, orderId
    Client->>Server: POST /api/razorpay/verify-payment (signature, order details...)
    Server->>Server: Compute SHA256 HMAC of (orderId + "|" + paymentId)
    alt Signature Valid
        Server->>Razorpay: Fetch payment info (razorpay.payments.fetch)
        Server->>DB: Save payment doc (status: 'SERVICE_BOOKED')
        Server-->>Client: Return { success: true }
        Client->>Client: Clear cart & redirect to /bookings
    else Signature Invalid
        Server-->>Client: Return { success: false }
    end
```

---

## Authentication & Authorization Model

### Session Management
Authentication relies on **JSON Web Tokens (JWT)**:
1. When a user logs in or registers successfully, the server creates a payload:
   ```javascript
   const payload = { user: { _id: user._id } };
   ```
2. The payload is signed with a secret (`JWT_SECRET`) and sent in a cookie named `token`:
   - `httpOnly: true` (prevents XSS access).
   - `secure: true` in production (forces HTTPS transmission).
   - `sameSite: "Lax"` (or `"None"` in production) to govern cross-site requests.
   - Lifetime: 1 day (`maxAge: 24 * 60 * 60 * 1000`).

### Middleware Routing Protection
The backend exposes `server/middleware/auth.js` defining:
- `authenticateUser`: Reads token from `req.cookies.token`, decodes it, verifies validity, and loads the User document into `req.user` without the password.
- `authenticateAdmin`: Wrapper that calls `authenticateUser` and checks if `req.user.role === "admin"`.
- `verifyResourceOwnership`: Custom helper ensuring the requested resource matches the authenticated user ID.
