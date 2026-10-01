import { createRouter, publicQuery, adminQuery } from "./trpc-middleware";
import { shippingRouter } from "./routers/shipping";
import { orderRouter } from "./routers/order";
import { dispatchRouter } from "./routers/dispatch";
import { cloudinaryRouter } from "./routers/cloudinary";
import { productRouter } from "./routers/product";
import { authRouter } from "./routers/auth";
import { settingsRouter } from "./routers/settings";

export const appRouter = createRouter({
  ping: publicQuery.query(() => ({ ok: true, ts: Date.now() })),
  verifyAdmin: adminQuery.query(({ ctx }) => ({ authorized: true, email: ctx.user?.email })),
  auth: authRouter,
  shipping: shippingRouter,
  order: orderRouter,
  dispatch: dispatchRouter,
  cloudinary: cloudinaryRouter,
  product: productRouter,
  settings: settingsRouter,
});

export type AppRouter = typeof appRouter;
