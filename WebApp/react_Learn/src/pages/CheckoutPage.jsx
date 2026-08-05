import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../hooks/useAuth.js";
import { useCart } from "../hooks/useCart.js";
import { useListAddressesQuery } from "../store/api/usersApi.js";
import {
  useCreateOrderMutation,
  useCreateRazorpayCheckoutOrderMutation,
  useConfirmRazorpayOrderMutation,
} from "../store/api/ordersApi.js";
import { useValidateCouponMutation } from "../store/api/couponsApi.js";
import { useGetSettingsQuery } from "../store/api/settingsApi.js";
import { PhoneInput } from "../components/PhoneInput.jsx";
import { FieldError } from "../components/FieldError.jsx";
import { getFieldErrors } from "../utils/formErrors.js";
import { resolveImageUrl, handleImageError } from "../utils/images.js";
import { loadRazorpayScript } from "../utils/loadRazorpayScript.js";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

const PAYMENT_METHODS = [
  { value: "COD", label: "Cash on delivery" },
  { value: "ONLINE", label: "Razorpay (UPI / Card / Netbanking)" },
];

const DELIVERY_METHODS = [
  { value: "HOME_DELIVERY", label: "Home delivery" },
  { value: "PICKUP", label: "Pickup from store" },
];

export function CheckoutPage() {
  const { user } = useAuth();
  const { items, totalPrice, clearCart } = useCart();

  const { data: addresses = [], isLoading: addressesLoading } = useListAddressesQuery();
  const { data: storeSettings } = useGetSettingsQuery();
  const [createOrder] = useCreateOrderMutation();
  const [createRazorpayCheckoutOrder] = useCreateRazorpayCheckoutOrderMutation();
  const [confirmRazorpayOrder] = useConfirmRazorpayOrderMutation();
  const [validateCoupon, { isLoading: applyingCoupon }] = useValidateCouponMutation();

  const [selectedAddressIdOverride, setSelectedAddressIdOverride] = useState("");
  const [manageAddresses, setManageAddresses] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState("HOME_DELIVERY");
  const [contactPhone, setContactPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [fieldErrors, setFieldErrors] = useState({});
  const [placing, setPlacing] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");

  const discountAmount = appliedCoupon?.discountAmount ?? 0;
  const orderTotal = Math.max(totalPrice - discountAmount, 0);

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];
  const selectedAddressId = selectedAddressIdOverride || defaultAddress?.id || "";
  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);

  function selectAddress(id) {
    setSelectedAddressIdOverride(id);
    setManageAddresses(false);
  }

  useEffect(() => {
    if (user?.phone) setContactPhone(user.phone);
  }, [user]);

  function handleDeliveryMethodChange(value) {
    setDeliveryMethod(value);
    setFieldErrors({});
  }

  async function handleApplyCoupon() {
    setCouponError("");
    try {
      const result = await validateCoupon({ code: couponInput, subtotal: totalPrice }).unwrap();
      setAppliedCoupon({ code: result.coupon.code, discountAmount: result.discountAmount });
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err.data?.error ?? "Could not apply this coupon.");
    }
  }

  function handleRemoveCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
  }

  async function handlePlaceOrder() {
    setFieldErrors({});

    if (deliveryMethod === "PICKUP" && !/^\d{10}$/.test(contactPhone)) {
      setFieldErrors({ contactPhone: "Enter a 10-digit phone number" });
      return;
    }

    setPlacing(true);
    try {
      const checkoutPayload = {
        deliveryMethod,
        ...(deliveryMethod === "HOME_DELIVERY" ? { addressId: selectedAddressId } : { contactPhone }),
        ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      };

      if (paymentMethod === "COD") {
        const order = await createOrder(checkoutPayload).unwrap();
        clearCart();
        setPlacedOrder(order);
        setPlacing(false);
        return;
      }

      // ONLINE: nothing is created on our side yet — only a Razorpay order is opened for
      // the computed total. The real order is only created once the payment is verified,
      // so a cancelled or failed payment here leaves nothing behind to clean up.
      const { razorpayKeyId, razorpayOrder } = await createRazorpayCheckoutOrder(checkoutPayload).unwrap();
      await openRazorpayCheckout({ checkoutPayload, razorpayKeyId, razorpayOrder });
    } catch (err) {
      setFieldErrors(getFieldErrors(err));
      toast.error(err.data?.error ?? "Could not place your order.");
      if (appliedCoupon) {
        setAppliedCoupon(null);
        setCouponError("Your coupon is no longer valid — please re-apply it.");
      }
      setPlacing(false);
    }
  }

  async function openRazorpayCheckout({ checkoutPayload, razorpayKeyId, razorpayOrder }) {
    const loaded = await loadRazorpayScript();
    if (!loaded) {
      toast.error("Could not load the payment gateway. Please try again.");
      setPlacing(false);
      return;
    }

    const razorpay = new window.Razorpay({
      key: razorpayKeyId,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      order_id: razorpayOrder.id,
      name: "TheUniqPick",
      description: "Order payment",
      prefill: {
        name: [user?.firstName, user?.lastName].filter(Boolean).join(" "),
        email: user?.email,
        contact: user?.phone,
      },
      theme: { color: "#171717" },
      handler: async (response) => {
        try {
          const order = await confirmRazorpayOrder({
            ...checkoutPayload,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }).unwrap();
          clearCart();
          setPlacedOrder(order);
        } catch (err) {
          toast.error(
            err.data?.error ?? "Your payment succeeded but the order could not be placed. Please contact support.",
          );
        } finally {
          setPlacing(false);
        }
      },
      modal: {
        // No order exists yet at this point (see comment above openRazorpayCheckout), so
        // cancelling just closes the popup — nothing to roll back, cart stays intact.
        ondismiss: () => {
          setPlacing(false);
          toast("Payment cancelled — no order was placed.");
        },
      },
    });

    razorpay.on("payment.failed", () => {
      toast.error("Payment failed — no order was placed. You can try again.");
    });

    razorpay.open();
  }

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center sm:px-6">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-8 w-8 text-green-600" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z"
              clipRule="evenodd"
            />
          </svg>
        </div>
        <h1 className="mt-6 text-2xl font-semibold text-neutral-900">Order placed successfully!</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Order #{placedOrder.id.slice(0, 8).toUpperCase()} — {currency.format(placedOrder.total)} —{" "}
          {placedOrder.isPaid
            ? "paid"
            : placedOrder.deliveryMethod === "PICKUP"
              ? "pay at pickup"
              : "pay on delivery"}
        </p>
        {placedOrder.deliveryMethod === "PICKUP" && (
          <p className="mt-1 text-sm text-neutral-500">We'll notify you when it's ready for pickup at the store.</p>
        )}
        <Link to="/products" className="mt-8 inline-block rounded-full bg-neutral-900 px-6 py-3 text-sm font-medium text-white hover:bg-neutral-800">
          Continue shopping
        </Link>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center sm:px-6">
        <p className="text-neutral-500">Your cart is empty.</p>
        <Link to="/products" className="mt-4 inline-block text-sm font-medium text-neutral-900 underline">
          Continue shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-semibold text-neutral-900">Checkout</h1>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-lg border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">Order summary</h2>
            <ul className="mt-4 divide-y divide-neutral-100">
              {items.map(({ product, quantity }) => (
                <li key={product.id} className="flex items-center gap-4 py-3 text-sm">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                    <img
                      src={resolveImageUrl(product.images?.[0])}
                      onError={handleImageError}
                      alt={product.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="flex-1 text-neutral-700">
                    {product.name} <span className="text-neutral-400">× {quantity}</span>
                  </span>
                  <span className="font-medium text-neutral-900">{currency.format(product.price * quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1 border-t border-neutral-200 pt-4 text-sm">
              <div className="flex justify-between text-neutral-500">
                <span>Subtotal</span>
                <span>{currency.format(totalPrice)}</span>
              </div>
              <div className="flex justify-between text-neutral-500">
                <span>Shipping</span>
                <span>Free</span>
              </div>
              {appliedCoupon && (
                <div className="flex justify-between text-red-600">
                  <span>Coupon ({appliedCoupon.code})</span>
                  <span>-{currency.format(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-neutral-900">
                <span>Total</span>
                <span>{currency.format(orderTotal)}</span>
              </div>
            </div>

            <div className="mt-4 border-t border-neutral-200 pt-4">
              {appliedCoupon ? (
                <div className="flex items-center justify-between rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">
                  <span>
                    Coupon <span className="font-medium">{appliedCoupon.code}</span> applied
                  </span>
                  <button type="button" onClick={handleRemoveCoupon} className="font-medium underline">
                    Remove
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Coupon code"
                    className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm uppercase focus:border-neutral-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={!couponInput.trim() || applyingCoupon}
                    className="shrink-0 rounded-md border border-neutral-900 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-400"
                  >
                    {applyingCoupon ? "Applying..." : "Apply"}
                  </button>
                </div>
              )}
              {couponError && <p className="mt-2 text-sm text-red-600">{couponError}</p>}
            </div>
          </section>

          <section className="rounded-lg border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">Contact details</h2>
            <dl className="mt-3 space-y-1 text-sm text-neutral-600">
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="shrink-0 font-medium text-neutral-900">Name:</dt>
                <dd className="min-w-0 break-words">{[user?.firstName, user?.lastName].filter(Boolean).join(" ") || "—"}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="shrink-0 font-medium text-neutral-900">Email:</dt>
                <dd className="min-w-0 break-words">{user?.email}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="shrink-0 font-medium text-neutral-900">Phone:</dt>
                <dd className="min-w-0 break-words">{user?.phone ?? "—"}</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="space-y-6 lg:sticky lg:top-6">
          <section className="rounded-lg border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">How would you like to get your order?</h2>
            <div className="mt-4 space-y-3">
              {DELIVERY_METHODS.map((method) => (
                <label
                  key={method.value}
                  className={`flex items-center gap-3 rounded-md border p-4 text-sm ${
                    deliveryMethod === method.value ? "border-neutral-900" : "border-neutral-200"
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    checked={deliveryMethod === method.value}
                    onChange={() => handleDeliveryMethodChange(method.value)}
                  />
                  {method.label}
                </label>
              ))}
            </div>
          </section>

          {deliveryMethod === "HOME_DELIVERY" ? (
            <section className="rounded-lg border border-neutral-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-neutral-900">Delivery address</h2>
                {addresses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManageAddresses((v) => !v)}
                    className="text-sm font-medium text-neutral-900 underline"
                  >
                    {manageAddresses ? "Cancel" : "Manage"}
                  </button>
                )}
              </div>

              {addressesLoading ? (
                <p className="mt-3 text-sm text-neutral-500">Loading...</p>
              ) : addresses.length === 0 ? (
                <p className="mt-3 text-sm text-amber-600">
                  You don't have a saved address yet. <Link to="/account" className="underline">Add one</Link> to continue.
                </p>
              ) : manageAddresses ? (
                <div className="mt-4 space-y-3">
                  {addresses.map((address) => (
                    <label
                      key={address.id}
                      className={`block cursor-pointer rounded-md border p-4 text-sm ${
                        selectedAddressId === address.id ? "border-neutral-900" : "border-neutral-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="address"
                        className="sr-only"
                        checked={selectedAddressId === address.id}
                        onChange={() => selectAddress(address.id)}
                      />
                      {address.label && <p className="font-medium text-neutral-900">{address.label}</p>}
                      <p className="text-neutral-700">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ""}
                      </p>
                      <p className="text-neutral-700">
                        {address.city}, {address.state} {address.postalCode}, India
                      </p>
                      <p className="text-neutral-500">{address.phone}</p>
                    </label>
                  ))}
                  <Link to="/account" className="block text-sm font-medium text-neutral-900 underline">
                    Add a new address
                  </Link>
                </div>
              ) : (
                selectedAddress && (
                  <div className="mt-4 rounded-md border border-neutral-900 p-4 text-sm">
                    <div className="flex items-center gap-2">
                      {selectedAddress.label && (
                        <p className="font-medium text-neutral-900">{selectedAddress.label}</p>
                      )}
                      {selectedAddress.isDefault && (
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-neutral-700">
                      {selectedAddress.line1}
                      {selectedAddress.line2 ? `, ${selectedAddress.line2}` : ""}
                    </p>
                    <p className="text-neutral-700">
                      {selectedAddress.city}, {selectedAddress.state} {selectedAddress.postalCode}, India
                    </p>
                    <p className="text-neutral-500">{selectedAddress.phone}</p>
                  </div>
                )
              )}
              <FieldError message={fieldErrors.addressId} />
            </section>
          ) : (
            <section className="rounded-lg border border-neutral-200 bg-white p-6">
              <h2 className="text-base font-semibold text-neutral-900">Pickup details</h2>
              {storeSettings?.addressLine1 && (
                <div className="mt-3 text-sm text-neutral-600">
                  <p className="font-medium text-neutral-900">Pickup location</p>
                  <p>
                    {storeSettings.addressLine1}
                    {storeSettings.addressLine2 ? `, ${storeSettings.addressLine2}` : ""}
                  </p>
                  <p>
                    {[storeSettings.city, storeSettings.state, storeSettings.postalCode].filter(Boolean).join(", ")}, India
                  </p>
                </div>
              )}

              <div className="mt-4">
                <label className="block text-sm font-medium text-neutral-700">Contact email</label>
                <input
                  value={user?.email ?? ""}
                  disabled
                  className="mt-1 w-full rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-500"
                />
              </div>

              <div className="mt-4">
                <label className="block text-sm font-medium text-neutral-700">Contact phone</label>
                <PhoneInput value={contactPhone} onChange={setContactPhone} required hasError={!!fieldErrors.contactPhone} />
                <FieldError message={fieldErrors.contactPhone} />
              </div>
            </section>
          )}

          <section className="rounded-lg border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">Payment method</h2>
            <div className="mt-4 space-y-3">
              {PAYMENT_METHODS.map((method) => (
                <label
                  key={method.value}
                  className={`flex items-center gap-3 rounded-md border p-4 text-sm ${
                    paymentMethod === method.value ? "border-neutral-900" : "border-neutral-200"
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === method.value}
                    onChange={() => setPaymentMethod(method.value)}
                  />
                  {method.label}
                </label>
              ))}
            </div>
          </section>

          <button
            onClick={handlePlaceOrder}
            disabled={
              placing ||
              (deliveryMethod === "HOME_DELIVERY" ? !selectedAddressId : !/^\d{10}$/.test(contactPhone))
            }
            className="w-full rounded-full bg-neutral-900 px-6 py-3 text-sm font-medium text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            {placing ? "Placing order..." : `Place order — ${currency.format(orderTotal)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
