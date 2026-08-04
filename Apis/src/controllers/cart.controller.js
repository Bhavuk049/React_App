import { z } from "zod";
import { prisma } from "../lib/prisma.js";

const CART_ITEM_INCLUDE = { product: { include: { category: true } } };

const addToCartSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).default(1),
});

const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(1),
});

export async function getCart(req, res) {
  const items = await prisma.cartItem.findMany({
    where: { userId: req.user.sub },
    include: CART_ITEM_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  res.json({ items });
}

export async function addToCart(req, res) {
  const { productId, quantity } = addToCartSchema.parse(req.body);

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || !product.isActive || product.isDeleted) {
    return res.status(404).json({ error: "Product not found" });
  }

  const existing = await prisma.cartItem.findUnique({
    where: { userId_productId: { userId: req.user.sub, productId } },
  });

  const desiredQuantity = Math.min((existing?.quantity ?? 0) + quantity, product.stock);
  if (desiredQuantity <= 0) {
    return res.status(409).json({ error: `${product.name} is out of stock.` });
  }

  const item = await prisma.cartItem.upsert({
    where: { userId_productId: { userId: req.user.sub, productId } },
    create: { userId: req.user.sub, productId, quantity: desiredQuantity },
    update: { quantity: desiredQuantity },
    include: CART_ITEM_INCLUDE,
  });
  res.status(201).json({ item });
}

export async function updateCartItem(req, res) {
  const { quantity } = updateCartItemSchema.parse(req.body);

  const product = await prisma.product.findUnique({ where: { id: req.params.productId } });
  if (!product || product.isDeleted) {
    return res.status(404).json({ error: "Product not found" });
  }

  const cappedQuantity = Math.min(quantity, product.stock);
  if (cappedQuantity <= 0) {
    return res.status(409).json({ error: `${product.name} is out of stock.` });
  }

  const item = await prisma.cartItem
    .update({
      where: { userId_productId: { userId: req.user.sub, productId: req.params.productId } },
      data: { quantity: cappedQuantity },
      include: CART_ITEM_INCLUDE,
    })
    .catch(() => null);

  if (!item) {
    return res.status(404).json({ error: "Item not in cart" });
  }
  res.json({ item });
}

export async function removeCartItem(req, res) {
  await prisma.cartItem.deleteMany({ where: { userId: req.user.sub, productId: req.params.productId } });
  res.status(204).send();
}

export async function clearCart(req, res) {
  await prisma.cartItem.deleteMany({ where: { userId: req.user.sub } });
  res.status(204).send();
}
