# Codebase Deep Dive

This document details the code implementations, React Context hook systems, API endpoint functions, and technical algorithms within the Genie application.

---

## 1. Frontend Context Hook Architectures

### AuthContext (`AuthContext.jsx`)
Coordinates user session state across components.
- **Initialization**: On component mount, the context executes `getUserDetails()` from `api.jsx`. If authenticated, it populates `user` and `isAuthenticated = true`.
- **Cart Preservation**: When logging out, `handleLogout` stores the active cart into `localStorage` before initiating the server logout call. This preserves guest session carts.
- **Role Checking**: Exposes an `isAdmin()` helper that inspects `user?.role === "admin"`.

### CartContext (`CartContext.jsx`)
Governs cart mutations and database syncing.
- **Cart Sync Effect**: Undergoers a two-way synchronization. 
  - If authenticated: any state mutation to `cartServices` triggers an asynchronous `updateUserCart` API update, saving the items array to MongoDB.
  - If guest: syncs the state directly to `localStorage` under `CART_STORAGE_KEY` ("userCart").
- **Cart Merging**: 
  - On login, it iterates through guest local items. It checks if the item is present in the database cart (`_id` comparison). If it is, the quantities are added. If not, it is pushed into the array. It updates the database and deletes the local storage copy.
- **Calculations**: Exposes floating-point calculations for:
  - `getCartSubTotal()`: Total value of items minus 18% tax (`totalInclusive - (totalInclusive * 0.18)`).
  - `getCartTax()`: 18% of total order value.
  - `getCartTotal()`: Sum of `OurPrice * quantity` across all elements.

---

## 2. Key React Page Integrations

### Service Details Discovery (`ServiceDetails.jsx`)
- Uses nested route navigation. Reads URL parameters via `useParams()`.
- Renders subcategory cards. If a subcategory has no `serviceTypes`, it immediately reroutes the user to `/services/:serviceName/:subcategory`.
- If `serviceTypes` are present, it renders Prime, Luxe, or Classic options and maps appropriate pricing indicator overlays (e.g. "₹₹" and "Premium" for Prime).

### Dynamic Product Listing (`ServiceList.jsx`)
- Lists individual items grouped by category.
- **Scrolling anchors**: Uses React `useRef` to initialize a dictionary map: `categoryRefs.current`. When mapping categories, elements are assigned a ref callback:
  ```javascript
  ref={(el) => (categoryRefs.current[category.name] = el)}
  ```
  Clicking a category button in the left sidebar calls `scrollToCategory(category.name)`, invoking:
  ```javascript
  categoryRefs.current[category]?.scrollIntoView({ behavior: "smooth" });
  ```

### Payment Checkout (`Cart.jsx`)
- Constructs order summary, listing individual items sorted by category.
- **Razorpay Options Handshake**:
  - Initializes payment payload and calls the backend `/razorpay/create-order` endpoint.
  - Passes returning `order.id` into Razorpay configuration along with customer prefill details (email, phone, name).
  - Defines the payment gateway verification handler:
    ```javascript
    handler: async function (response) {
        const verificationData = {
            userId: user._id,
            razorpay_order_id: order.id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
            orderDetails: orderData,
        };
        const verification = await verifyRazorpayPayment(verificationData);
        if (verification.success) {
            // clear cart & redirect to /bookings
        }
    }
    ```

---

## 3. Backend API Routings & Operations

### 1. User & Cart Operations (`routes/users.js`)
- `/register`: Registers user accounts. Hashes passwords manually using `bcrypt` and issues cookie payload.
- `/login`: Compares passwords (contains a critical bypass detail described in the Pitfalls document).
- `/cart` (PUT): Replaces the entire cart array in the User model. Converts items, quantities, and prices to strict schema formats (e.g., parsing integers and floats, wrapping descriptions in arrays).
- `/cart` (GET): Retrieves the current authenticated user's cart array.

### 2. Service Management (`routes/AdminServices.js` & `routes/AdminServicesRouter.js`)
- Provides CRUD endpoints for the catalog.
- **Image Processing**: Multer is configured to intercept file streams and write them to the local uploads directory:
  ```javascript
  const storage = multer.diskStorage({
      destination: (req, file, cb) => {
          cb(null, "public/assets/services/");
      },
      filename: (req, file, cb) => {
          cb(null, `service-${Date.now()}${path.extname(file.originalname)}`);
      },
  });
  ```
- File extensions are validated (`.svg`, `.png`, `.jpg`, `.jpeg`, `.webp`), capping file size at 5MB.
- When deleting a service, the server uses Node's filesystem module to remove physical files asynchronously via `fs.unlinkSync`.

### 3. Razorpay Orders & Verification (`routes/razorpay.js`)
- **HMAC Signatures**: Verifies signature integrity using Node's cryptographic module:
  ```javascript
  const sign = razorpay_order_id + "|" + razorpay_payment_id;
  const expectedSign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(sign)
      .digest("hex");
  ```
  If `razorpay_signature === expectedSign`, the transaction is logged as valid and saved to the database.
- Captures status transitions: if Razorpay status is `"captured"`, the server sets local transaction status to `"SERVICE_BOOKED"`.
