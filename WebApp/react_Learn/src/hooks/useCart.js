import { useDispatch, useSelector } from "react-redux";
import {
  addItem as addItemAction,
  clearCart as clearCartAction,
  removeItem as removeItemAction,
  selectCartItems,
  selectCartTotalItems,
  selectCartTotalPrice,
  updateQuantity as updateQuantityAction,
} from "../store/slices/cartSlice.js";
import {
  useAddToCartMutation,
  useClearServerCartMutation,
  useGetCartQuery,
  useRemoveCartItemMutation,
  useUpdateCartItemMutation,
} from "../store/api/cartApi.js";

export function useCart() {
  const dispatch = useDispatch();
  const isAuthed = !!useSelector((state) => state.auth.user);

  const localItems = useSelector(selectCartItems);
  const localTotalItems = useSelector(selectCartTotalItems);
  const localTotalPrice = useSelector(selectCartTotalPrice);

  const { data: serverCartItems = [] } = useGetCartQuery(undefined, { skip: !isAuthed });
  const [addToCartMutation] = useAddToCartMutation();
  const [updateCartItemMutation] = useUpdateCartItemMutation();
  const [removeCartItemMutation] = useRemoveCartItemMutation();
  const [clearServerCartMutation] = useClearServerCartMutation();

  const items = isAuthed
    ? serverCartItems.map(({ product, quantity }) => ({ product, quantity }))
    : localItems;
  const totalItems = isAuthed ? items.reduce((sum, i) => sum + i.quantity, 0) : localTotalItems;
  const totalPrice = isAuthed
    ? items.reduce((sum, i) => sum + i.quantity * Number(i.product.price), 0)
    : localTotalPrice;

  function addItem(product, quantity = 1) {
    if (isAuthed) {
      return addToCartMutation({ productId: product.id, quantity }).unwrap();
    }
    dispatch(addItemAction({ product, quantity }));
  }

  function updateQuantity(productId, quantity) {
    if (isAuthed) {
      return quantity < 1
        ? removeCartItemMutation(productId).unwrap()
        : updateCartItemMutation({ productId, quantity }).unwrap();
    }
    dispatch(updateQuantityAction({ productId, quantity }));
  }

  function removeItem(productId) {
    if (isAuthed) {
      return removeCartItemMutation(productId).unwrap();
    }
    dispatch(removeItemAction(productId));
  }

  function clearCart() {
    if (isAuthed) {
      return clearServerCartMutation().unwrap();
    }
    dispatch(clearCartAction());
  }

  return { items, addItem, removeItem, updateQuantity, clearCart, totalItems, totalPrice };
}
