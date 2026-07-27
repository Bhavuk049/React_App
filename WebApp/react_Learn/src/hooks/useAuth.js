import { useDispatch, useSelector } from "react-redux";
import { useAdminLoginMutation, useLogoutMutation, useRequestOtpMutation, useVerifyOtpMutation } from "../store/api/authApi.js";
import { useAddToCartMutation } from "../store/api/cartApi.js";
import { logout as logoutAction, setCredentials, setUser } from "../store/slices/authSlice.js";
import { clearCart as clearCartAction, selectCartItems } from "../store/slices/cartSlice.js";

export function useAuth() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const loading = useSelector((state) => state.auth.loading);
  const guestCartItems = useSelector(selectCartItems);
  const [requestOtpMutation] = useRequestOtpMutation();
  const [verifyOtpMutation] = useVerifyOtpMutation();
  const [adminLoginMutation] = useAdminLoginMutation();
  const [logoutMutation] = useLogoutMutation();
  const [addToCartMutation] = useAddToCartMutation();

  async function requestOtp(email) {
    return requestOtpMutation(email).unwrap();
  }

  // A guest who added items before logging in shouldn't lose them — push the local
  // cart into their server-backed one, then clear the local copy.
  async function mergeGuestCart() {
    if (guestCartItems.length === 0) return;
    await Promise.all(
      guestCartItems.map((item) =>
        addToCartMutation({ productId: item.product.id, quantity: item.quantity }).catch(() => {}),
      ),
    );
    dispatch(clearCartAction());
  }

  async function verifyOtp(email, code) {
    const data = await verifyOtpMutation({ email, code }).unwrap();
    if (data.status === "authenticated") {
      dispatch(setCredentials(data));
      await mergeGuestCart();
    }
    return data;
  }

  async function adminLogin(email, password) {
    const data = await adminLoginMutation({ email, password }).unwrap();
    dispatch(setCredentials(data));
    await mergeGuestCart();
    return data.user;
  }

  function setCurrentUser(updatedUser) {
    dispatch(setUser(updatedUser));
  }

  function logout() {
    const refreshToken = localStorage.getItem("refreshToken");
    if (refreshToken) {
      logoutMutation(refreshToken).catch(() => {});
    }
    dispatch(logoutAction());
  }

  return { user, loading, requestOtp, verifyOtp, adminLogin, setCurrentUser, logout };
}
