import { apiSlice } from "../apiSlice.js";

function listTags(coupons = []) {
  return [...coupons.map((c) => ({ type: "Coupon", id: c.id })), { type: "Coupon", id: "LIST" }];
}

export const couponsApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    adminListCoupons: builder.query({
      query: (params = {}) => ({ url: "/coupons/admin", params }),
      providesTags: (result) => listTags(result?.coupons),
    }),
    adminGetCoupon: builder.query({
      query: (id) => ({ url: `/coupons/admin/${id}` }),
      transformResponse: (response) => response.coupon,
      providesTags: (result, error, id) => [{ type: "Coupon", id }],
    }),
    createCoupon: builder.mutation({
      query: (payload) => ({ url: "/coupons", method: "post", data: payload }),
      transformResponse: (response) => response.coupon,
      invalidatesTags: [{ type: "Coupon", id: "LIST" }],
    }),
    updateCoupon: builder.mutation({
      query: ({ id, payload }) => ({ url: `/coupons/${id}`, method: "patch", data: payload }),
      transformResponse: (response) => response.coupon,
      invalidatesTags: (result, error, { id }) => [
        { type: "Coupon", id },
        { type: "Coupon", id: "LIST" },
      ],
    }),
    deleteCoupon: builder.mutation({
      query: (id) => ({ url: `/coupons/${id}`, method: "delete" }),
      invalidatesTags: [{ type: "Coupon", id: "LIST" }],
    }),
    validateCoupon: builder.mutation({
      query: (payload) => ({ url: "/coupons/validate", method: "post", data: payload }),
    }),
  }),
});

export const {
  useAdminListCouponsQuery,
  useAdminGetCouponQuery,
  useCreateCouponMutation,
  useUpdateCouponMutation,
  useDeleteCouponMutation,
  useValidateCouponMutation,
} = couponsApi;
