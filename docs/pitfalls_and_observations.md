# Pitfalls, Security Vulnerabilities, and Code Quirks

During the deep-dive analysis of the codebase, several major bugs, security loopholes, and architectural quirks were identified. These issues range from authentication bypasses to non-functional API endpoints.

---

## Critical Security Vulnerabilities

### 1. Universal Authentication Bypass on Login (`server/routes/users.js`)
The login route executes the following sequence:
```javascript
// server/routes/users.js (Lines 116-121)
const salt = await bcrypt.genSalt(10);
user.password = await bcrypt.hash(password, salt);

const isMatch = await bcrypt.compare(password, user.password);
if (!isMatch) {
    return res.status(400).json({ msg: "Invalid Credentials" });
}
```
> [!CAUTION]
> **Impact**: Overwrites the user's password in memory with a newly generated hash of the *entered* password, and then compares the entered password against this brand-new hash. Because of this, `isMatch` is **always true**, meaning **any password** will allow login to any valid account. Furthermore, since `user.password` in memory is mutated, if any subsequent code triggers a database save on this user instance, their database password will be overwritten with the incorrect password's hash.

---

### 2. Completely Unprotected Admin Routes (`server/server.js`)
In the main backend entrypoint, admin routes are registered as standard middleware:
```javascript
// server/server.js (Lines 44-47)
app.use("/api/admin/services", AdminServices);
app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/admin/servicedetails", adminServicesRouter);
app.use("/api/admin/bookings", adminBookingsRoutes);
```
> [!WARNING]
> **Impact**: There is no router-level authentication or authorization middleware registered for these routes. In the route files (`AdminServices.js`, `AdminDashboard.js`, etc.), no middleware imports exist. As a result, the entire admin backend API is completely open to the public; anyone can query dashboard statistics or perform CRUD operations (adding, updating, or deleting services and bookings) directly through API requests (e.g., Postman/curl) without logging in.

---

### 3. Non-Functional `isAdmin` Authorization Middleware (`server/middleware/auth.js`)
If an admin endpoint decides to incorporate protection using the helper `isAdmin` middleware, it will fail:
```javascript
// server/middleware/auth.js (Lines 103-124)
export const isAdmin = async (req, res, next) => {
    ...
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);
```
> [!WARNING]
> **Impact**: The JWT payload generated during authentication is signed as:
> ```javascript
> const payload = { user: { _id: user._id } };
> ```
> Since the token holds `decoded.user._id`, the reference `decoded.userId` yields `undefined`. Consequently, `User.findById(undefined)` will not return the admin user, causing the middleware to always throw a `"Not authorized as admin"` or `"Token is not valid"` error.

---

## Major Software Bugs

### 1. Broken Service Details Route (`server/routes/servicedetails.js`)
The route file is coded as:
```javascript
// server/routes/servicedetails.js (Lines 7-14)
router.get("/servicedetails", async (req, res) => {
    try {
        const serviceDetails = await Service.find();
        res.json(services); // ReferenceError: services is not defined
```
> [!IMPORTANT]
> **Impact**: Requesting `/api/services/servicedetails` immediately crashes the response handler with a ReferenceError (`services is not defined`), resulting in a HTTP 500 error response.

---

### 2. Double Password Hashing during Registration (`server/routes/users.js`)
In the registration handler:
1. The route manually hashes the password before calling the constructor:
   ```javascript
   const salt = await bcrypt.genSalt(10);
   user.password = await bcrypt.hash(password, salt);
   await user.save();
   ```
2. However, the `UserSchema` itself defines a pre-save hook that intercepts the save:
   ```javascript
   UserSchema.pre('save', async function(next) {
       if (!this.isModified('password')) return next();
       const salt = await bcrypt.genSalt(10);
       this.password = await bcrypt.hash(this.password, salt);
   ```
> [!IMPORTANT]
> **Impact**: Since `password` is modified during creation, the pre-save hook fires and hashes the already-hashed password a second time. The database therefore stores `hash(hash(password))`. If the login route's password comparison bug is ever fixed, logins will fail because the comparison will attempt to verify against a double-hashed password.

---

### 3. Erroneous Dashboard Status Mapping (`server/routes/AdminDashboard.js`)
In the statistics aggregation pipeline, the payment status codes are mapped as follows:
```javascript
// server/routes/AdminDashboard.js (Lines 96-110)
branches: [
    {
        case: { $eq: ["$_id", "SERVICE_BOOKED"] },
        then: "Success",
    },
    {
        case: { $eq: ["$_id", "PROVIDER_ASSIGNED"] },
        then: "Pending",
    },
    {
        case: { $eq: ["$_id", "SERVICE_COMPLETED"] },
        then: "Failed",
    },
]
```
> [!IMPORTANT]
> **Impact**: A service status of `SERVICE_COMPLETED` (a successfully completed job) is mapped to `"Failed"` on the admin dashboard interface. This results in highly distorted analytics, showing completed jobs as failures.
