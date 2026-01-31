
import express, { Router } from "express";
import { promises as fs } from "fs";
import path from "path";

async function ensureFile(filePath, defaultContent = "[]") {
  try { await fs.access(filePath); }
  catch {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, defaultContent);
  }
}

async function readJSON(filePath) {
  await ensureFile(filePath, "[]");
  const content = await fs.readFile(filePath, "utf-8");
  return content ? JSON.parse(content) : [];
}

async function writeJSON(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2));
}

class ProductManager {
  constructor(filePath) { this.filePath = filePath; }

  async getProducts() { return await readJSON(this.filePath); }

  async getProductById(id) {
    const products = await readJSON(this.filePath);
    return products.find(p => String(p.id) === String(id)) || null;
  }

  #generateId(products) {
    const maxId = products.reduce((m, p) => Math.max(m, Number(p.id)), 0);
    return String(maxId + 1);
  }

  async addProduct(data) {
    const products = await readJSON(this.filePath);
    const required = ["title","description","code","price","stock","category"];
    for (const f of required) {
      if (!data[f]) throw new Error(`Campo requerido faltante: ${f}`);
    }
    if (products.some(p => p.code === data.code)) {
      throw new Error("El campo code ya existe.");
    }
    const product = {
      id: this.#generateId(products),
      title: String(data.title),
      description: String(data.description),
      code: String(data.code),
      price: Number(data.price),
      status: data.status !== undefined ? Boolean(data.status) : true,
      stock: Number(data.stock),
      category: String(data.category),
      thumbnails: Array.isArray(data.thumbnails) ? data.thumbnails.map(String) : []
    };
    products.push(product);
    await writeJSON(this.filePath, products);
    return product;
  }

  async updateProduct(id, updates) {
    const products = await readJSON(this.filePath);
    const index = products.findIndex(p => String(p.id) === String(id));
    if (index === -1) return null;
    const { id: _ignored, ...safe } = updates;
    products[index] = { ...products[index], ...safe };
    await writeJSON(this.filePath, products);
    return products[index];
  }

  async deleteProduct(id) {
    const products = await readJSON(this.filePath);
    const index = products.findIndex(p => String(p.id) === String(id));
    if (index === -1) return false;
    products.splice(index, 1);
    await writeJSON(this.filePath, products);
    return true;
  }
}

class CartManager {
  constructor(filePath) { this.filePath = filePath; }

  #generateId(carts) {
    const maxId = carts.reduce((m, c) => Math.max(m, Number(c.id)), 0);
    return String(maxId + 1);
  }

  async createCart() {
    const carts = await readJSON(this.filePath);
    const cart = { id: this.#generateId(carts), products: [] };
    carts.push(cart);
    await writeJSON(this.filePath, carts);
    return cart;
  }

  async getCartById(id) {
    const carts = await readJSON(this.filePath);
    return carts.find(c => String(c.id) === String(id)) || null;
  }

  async addProductToCart(cid, pid) {
    const carts = await readJSON(this.filePath);
    const cIndex = carts.findIndex(c => String(c.id) === String(cid));
    if (cIndex === -1) return null;
    const cart = carts[cIndex];
    const pIndex = cart.products.findIndex(p => String(p.product) === String(pid));
    if (pIndex === -1) cart.products.push({ product: String(pid), quantity: 1 });
    else cart.products[pIndex].quantity++;
    carts[cIndex] = cart;
    await writeJSON(this.filePath, carts);
    return cart;
  }
}

const PRODUCTS_PATH = path.resolve("data/products.json");
const CARTS_PATH = path.resolve("data/carts.json");

await ensureFile(PRODUCTS_PATH, "[]");
await ensureFile(CARTS_PATH, "[]");

const productManager = new ProductManager(PRODUCTS_PATH);
const cartManager = new CartManager(CARTS_PATH);

const productsRouter = Router();
const cartsRouter = Router();

productsRouter.get("/", async (_, res) => {
  res.json({ status: "success", payload: await productManager.getProducts() });
});

productsRouter.get("/:pid", async (req, res) => {
  const p = await productManager.getProductById(req.params.pid);
  if (!p) return res.status(404).json({ error: "Producto no encontrado" });
  res.json({ status: "success", payload: p });
});

productsRouter.post("/", async (req, res) => {
  try {
    const p = await productManager.addProduct(req.body);
    res.status(201).json({ status: "success", payload: p });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

productsRouter.put("/:pid", async (req, res) => {
  const p = await productManager.updateProduct(req.params.pid, req.body);
  if (!p) return res.status(404).json({ error: "Producto no encontrado" });
  res.json({ status: "success", payload: p });
});

productsRouter.delete("/:pid", async (req, res) => {
  const ok = await productManager.deleteProduct(req.params.pid);
  if (!ok) return res.status(404).json({ error: "Producto no encontrado" });
  res.json({ status: "success", payload: true });
});

cartsRouter.post("/", async (_, res) => {
  res.status(201).json({ status: "success", payload: await cartManager.createCart() });
});

cartsRouter.get("/:cid", async (req, res) => {
  const c = await cartManager.getCartById(req.params.cid);
  if (!c) return res.status(404).json({ error: "Carrito no encontrado" });
  res.json({ status: "success", payload: c.products });
});

cartsRouter.post("/:cid/product/:pid", async (req, res) => {
  const p = await productManager.getProductById(req.params.pid);
  if (!p) return res.status(404).json({ error: "Producto no existe" });
  const c = await cartManager.addProductToCart(req.params.cid, req.params.pid);
  if (!c) return res.status(404).json({ error: "Carrito no encontrado" });
  res.json({ status: "success", payload: c });
});

const app = express();
app.use(express.json());
app.use("/api/products", productsRouter);
app.use("/api/carts", cartsRouter);

app.listen(8080, () => console.log("Servidor en puerto 8080"));
