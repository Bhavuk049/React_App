import { apiSlice } from "../apiSlice.js";

const CART_LIST_TAG = { type: "Cart", id: "LIST" };

export const cartApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getCart: builder.query({
      query: () => ({ url: "/cart" }),
      transformResponse: (response) => response.items,
      providesTags: [CART_LIST_TAG],
    }),
    addToCart: builder.mutation({
      query: ({ productId, quantity = 1 }) => ({ url: "/cart", method: "post", data: { productId, quantity } }),
      invalidatesTags: [CART_LIST_TAG],
    }),
    updateCartItem: builder.mutation({
      query: ({ productId, quantity }) => ({ url: `/cart/${productId}`, method: "patch", data: { quantity } }),
      invalidatesTags: [CART_LIST_TAG],
    }),
    removeCartItem: builder.mutation({
      query: (productId) => ({ url: `/cart/${productId}`, method: "delete" }),
      invalidatesTags: [CART_LIST_TAG],
    }),
    clearServerCart: builder.mutation({
      query: () => ({ url: "/cart", method: "delete" }),
      invalidatesTags: [CART_LIST_TAG],
    }),
  }),
});

export const {
  useGetCartQuery,
  useAddToCartMutation,
  useUpdateCartItemMutation,
  useRemoveCartItemMutation,
  useClearServerCartMutation,
} = cartApi;
