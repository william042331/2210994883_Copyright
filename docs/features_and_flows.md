# Features and Flows

This document details the functional features and state-transition flows of the Genie platform for both **Customers** (users seeking home services) and **Administrators** (managing catalog and bookings).

---

## Customer Flow Overview

```mermaid
flowchart TD
    Start([Visitor lands on Home Page]) --> Browse[Browse high-level service categories]
    Browse --> SelectService[Select Category e.g., Women's Salon & Spa]
    SelectService --> SelectSubcategory[Select Subcategory e.g., Salon for Women]
    
    SelectSubcategory --> HasServiceTypes{Has Service Types?}
    HasServiceTypes -- Yes --> SelectType[Select Type: Luxe / Prime / Classic]
    HasServiceTypes -- No --> ListServices[Display Service Lists directly]
    SelectType --> ListServices
    
    ListServices --> AddToCart[Add service to cart]
    AddToCart --> Checkout{Proceed to Checkout}
    Checkout --> IsLoggedIn{Authenticated?}
    
    IsLoggedIn -- No --> LoginRegister[Login / Register Modal Portal]
    LoginRegister --> SyncCart[Merge local cart into DB cart]
    SyncCart --> PaymentGate[Razorpay Gateway Modal]
    
    IsLoggedIn -- Yes --> PaymentGate
    
    PaymentGate --> VerifyPay{Payment Captured & Verified?}
    VerifyPay -- Yes --> SaveBooking[Save payment as SERVICE_BOOKED & clear cart]
    SaveBooking --> BookingsPage[Redirect to User Bookings Page]
    VerifyPay -- No --> AlertFail[Show payment error]
```

---

## Detailed Feature Descriptions (Customer)

### 1. Account Authentication & Portal Overlays
- **Registration**: Captures `first_name`, `last_name`, `email`, `phone`, and `password`. Enforces validation (e.g., password length $\ge 6$, phone is 10 digits).
- **Login**: Auths via email or phone + password. Upon login success, registers credentials as cookie token, fetches user profile (cart items included), and sets user state in `AuthContext`.
- **Portal Manager**: Managed via `PortalContext` toggling overlays for login, registration, and location search without full-page reloads.

### 2. Service Exploration & Navigation
- Customer navigates Category -> Subcategory -> ServiceType (Luxe, Prime, Classic) -> Services List.
- The UI features a sidebar in `ServiceList.jsx` containing anchor links mapped to specific category elements (`categoryRefs.current[categoryName]`). Clicking an anchor scrolls the catalog smooth-scrolling onto screen.

### 3. Cart Lifecycle & Synced Merging
The platform features an off-line guest cart:
- **Guest State**: Cart state is stored in `localStorage` under `userCart`. Users can add, delete, or modify quantities.
- **Merge-on-Login Algorithm**:
  1. Once user logs in, `CartContext.jsx` initiates a merge.
  2. If the user had items in local cart, `mergeCartsOnLogin` compares local items with items stored on the database cart.
  3. If duplicates are found, quantities are summed.
  4. The merged list is updated on the server database cart via `PUT /api/users/cart`, and the client-side local cart is wiped.
  5. The server calculates cart item details (Price, MRP, Category, Title, Sub-total, Tax).
- **Checkout Checkout Billing Calculation**:
  - Subtotal: Total of `OurPrice * quantity` excluding 18% GST tax.
  - Tax (GST): 18% of total order value.
  - Total: Net subtotal + tax.

### 4. Booking & Order History
- Fetches verified payment orders via `/api/razorpay/bookings/:userId` sorted descending (`createdAt: -1`).
- Displays detailed orders including: Order ID, placement timestamp (formatted via `date-fns`), payment methods, line items with thumbnails, and current booking state badge (`SERVICE_BOOKED`, `PROVIDER_ASSIGNED`, `SERVICE_COMPLETED`).

---

## Administrator Flow Overview

```mermaid
flowchart TD
    AdminLogin([Admin Auth Client-Side Route]) --> Dashboard[Admin Dashboard Panel]
    Dashboard --> Action{Choose Administrative Action}
    
    Action --> ViewStats[View Performance Graphs & Revenue Stats]
    Action --> ServiceMgmt[Service Management Catalog]
    Action --> BookingMgmt[Booking Status Management]
    
    ServiceMgmt --> ServiceCRUD[Create / Edit / Delete services & images]
    ServiceCRUD --> DetailCRUD[Create / Edit / Delete subcategories, types, and items]
    
    BookingMgmt --> ViewBookings[View all customer bookings]
    ViewBookings --> UpdateStatus[Update status: SERVICE_BOOKED -> PROVIDER_ASSIGNED -> SERVICE_COMPLETED]
```

---

## Detailed Feature Descriptions (Admin)

### 1. Dashboard Statistics
- **Analytics aggregation pipeline** (`AdminDashboard.js`):
  - Period Revenue Stats: Computes gross sales of verified payments (`SERVICE_BOOKED`).
  - Top Services: SQL-like aggregation ($unwind -> $group -> $sort) summing quantity and revenue generated per unique service title.
  - Payment Status distribution.
  - Monthly Sales Trend: Groups orders by year/month to return monthly aggregates for visual charts (rendered using `Recharts` LineChart).
  - Recent Payments: Short list of the last 5 transactions.

### 2. Catalog Management (CRUD)
- **Base Services**: Admins can upload category thumbnails using `multer` (saving onto `public/assets/services/`), edit titles, and re-arrange service orders.
- **Nested Detail Configurations**:
  - Add/modify/remove subcategories (Luxe / Prime / Classic details).
  - Manage nested service items: titles, descriptions (bullet lists), prices, original MRPs, and item thumbnails.

### 3. Booking Status Progression
- Admins fetch all payments sorted chronologically.
- A status dropdown menu allows shifting booking statuses:
  1. `SERVICE_BOOKED` (Order verified, client notified)
  2. `PROVIDER_ASSIGNED` (Staff dispatched)
  3. `SERVICE_COMPLETED` (Job done)
- Status modifications trigger backend writes saving to the `Payment` collection.
