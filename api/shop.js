import { requireActiveUser } from "../server/auth.js";
import { listOwnedShopItems } from "../server/models/payment.js";

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      res.setHeader?.("Allow", "GET");
      return res.status(405).json({ error: "Method not allowed" });
    }
    const { userId } = await requireActiveUser(req);
    return res.status(200).json({ itemIds: await listOwnedShopItems(userId) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ error: error.message || "暂时无法读取已拥有物品" });
  }
}
