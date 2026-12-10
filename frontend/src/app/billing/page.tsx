"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Mic,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useToast } from "../../components/shared/ToastProvider";
import { TopHeader } from "../../components/shared/TopHeader";
import { EmptyState } from "../../components/ui/EmptyState";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useInventory } from "../../hooks/useInventory";
import { checkout, formatCurrency, parseVoiceCommand } from "../../lib/api";
import type { PaymentMethod, Product } from "../../lib/types";

interface CartLine {
  product: Product;
  quantity: number;
}

export default function BillingPage() {
  const { showToast } = useToast();
  const { products, search, setSearch, loading, refresh } = useInventory();

  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [checkingOut, setCheckingOut] = useState(false);

  const [voiceText, setVoiceText] = useState("");
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceAction, setVoiceAction] = useState<"add" | "remove" | "unknown">("add");
  const [voiceQty, setVoiceQty] = useState(1);
  const [voiceMatches, setVoiceMatches] = useState<Product[]>([]);
  const [listening, setListening] = useState(false);

  const cartQtyMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const line of cart) {
      map.set(line.product.id, line.quantity);
    }
    return map;
  }, [cart]);

  const addToCart = (product: Product, qty = 1) => {
    if (product.stock <= 0) {
      showToast(`"${product.name}" is out of stock.`, "error");
      return;
    }

    setCart((prev) => {
      const existing = prev.find((line) => line.product.id === product.id);
      if (existing) {
        const nextQty = existing.quantity + qty;
        if (nextQty > product.stock) {
          showToast(
            `Only ${product.stock} units of "${product.name}" available.`,
            "error"
          );
          return prev;
        }
        return prev.map((line) =>
          line.product.id === product.id ? { ...line, quantity: nextQty } : line
        );
      }

      if (qty > product.stock) {
        showToast(
          `Only ${product.stock} units of "${product.name}" available.`,
          "error"
        );
        return prev;
      }
      return [...prev, { product, quantity: qty }];
    });
  };

  const removeFromCart = (productId: number, qty?: number) => {
    setCart((prev) => {
      if (qty === undefined) {
        return prev.filter((line) => line.product.id !== productId);
      }
      return prev
        .map((line) =>
          line.product.id === productId
            ? { ...line, quantity: line.quantity - qty }
            : line
        )
        .filter((line) => line.quantity > 0);
    });
  };

  const updateCartQty = (productId: number, nextQty: number) => {
    if (nextQty <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((line) => {
        if (line.product.id !== productId) return line;
        if (nextQty > line.product.stock) {
          showToast(
            `Only ${line.product.stock} units of "${line.product.name}" available.`,
            "error"
          );
          return line;
        }
        return { ...line, quantity: nextQty };
      })
    );
  };

  const applyVoiceChoice = (product: Product) => {
    if (voiceAction === "remove") {
      removeFromCart(product.id, voiceQty);
      showToast(`Removed ${voiceQty} × ${product.name} from cart.`, "info");
    } else {
      addToCart(product, voiceQty);
      showToast(`Added ${voiceQty} × ${product.name} to cart.`, "success");
    }
    setVoiceMatches([]);
  };

  const handleVoiceParse = async (textOverride?: string) => {
    const command = (textOverride ?? voiceText).trim();
    if (!command) return;

    setVoiceLoading(true);
    try {
      const parsed = await parseVoiceCommand(command);
      setVoiceAction(parsed.action);
      setVoiceQty(parsed.quantity);

      if (parsed.matches.length === 0) {
        setVoiceMatches([]);
        showToast(`No products matched "${parsed.query || command}".`, "info");
      } else if (parsed.matches.length === 1) {
        const chosen = parsed.matches[0];
        if (parsed.action === "remove") {
          removeFromCart(chosen.id, parsed.quantity);
          showToast(
            `Removed ${parsed.quantity} × ${chosen.name} from cart.`,
            "info"
          );
        } else {
          addToCart(chosen, parsed.quantity);
          showToast(
            `Added ${parsed.quantity} × ${chosen.name} to cart.`,
            "success"
          );
        }
        setVoiceMatches([]);
      } else {
        setVoiceMatches(parsed.matches);
        showToast(
          `Found ${parsed.matches.length} matches for "${parsed.query}". Select one below.`,
          "info"
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Voice command failed.",
        "error"
      );
    } finally {
      setVoiceLoading(false);
    }
  };

  const handleMicListen = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };

    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      showToast(
        "Browser speech recognition is unavailable here. Type a command instead (e.g., Add 2 chocolates).",
        "info"
      );
      return;
    }

    const recognition = new Recognition();
    recognition.lang = "en-IN";
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      setVoiceText(transcript);
      void handleVoiceParse(transcript);
    };
    recognition.onerror = () => {
      setListening(false);
      showToast("Could not capture speech. Try typing your command.", "error");
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const totalAmount = cart.reduce(
    (sum, line) => sum + line.product.selling_price * line.quantity,
    0
  );

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setCheckingOut(true);
    try {
      const tx = await checkout({
        items: cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
        })),
        payment_method: paymentMethod,
      });
      setCart([]);
      await refresh();
      showToast(
        `Bill #${tx.id} completed (${formatCurrency(tx.total)} via ${tx.payment_method}).`,
        "success"
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Checkout failed.",
        "error"
      );
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="page-enter" style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
      <TopHeader
        title="Billing & POS"
        subtitle="Create customer bills by tapping items or speaking a voice command."
        icon={ShoppingCart}
        iconTone="emerald"
        actions={
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => void refresh()}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {loading ? "Refreshing..." : "Refresh Items"}
          </button>
        }
      />

      <section className="card" aria-label="Voice billing assistant">
        <div className="voice-bar">
          <div className="search-input-wrap" style={{ minWidth: "240px" }}>
            <Sparkles size={16} className="search-icon-inline" />
            <input
              type="text"
              className="input input--with-icon"
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleVoiceParse();
                }
              }}
              placeholder='Try voice command: "Add 2 chocolates" or "Add 3 water"'
              aria-label="Voice command input"
            />
          </div>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleMicListen}
            disabled={listening}
          >
            <Mic size={15} />
            {listening ? "Listening..." : "Speak"}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleVoiceParse()}
            disabled={voiceLoading || !voiceText.trim()}
          >
            {voiceLoading ? "Parsing..." : "Add by Voice"}
          </button>
        </div>

        {voiceMatches.length > 0 ? (
          <div className="voice-matches">
            <div className="card-title-row" style={{ marginBottom: "8px" }}>
              <strong>
                Select matching product ({voiceAction} {voiceQty}):
              </strong>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setVoiceMatches([])}
              >
                Dismiss
              </button>
            </div>
            <div className="header-actions">
              {voiceMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => applyVoiceChoice(match)}
                  disabled={voiceAction === "add" && match.stock <= 0}
                >
                  {match.name} · {formatCurrency(match.selling_price)} (
                  {match.stock} left)
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="billing-grid">
        <div className="card">
          <div className="card-title-row">
            <h2>Store Products</h2>
            <div className="search-input-wrap" style={{ maxWidth: "280px" }}>
              <Search size={15} className="search-icon-inline" />
              <input
                type="search"
                className="input input--with-icon"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item or barcode..."
                aria-label="Search billing catalog"
              />
            </div>
          </div>

          {loading && products.length === 0 ? (
            <SkeletonRows count={4} />
          ) : products.length === 0 ? (
            <EmptyState
              icon={Search}
              tone="amber"
              title="No matching products"
              description="Try searching with another product name, category, or barcode."
            />
          ) : (
            <div className="catalog-grid">
              {products.map((product) => {
                const inCart = cartQtyMap.get(product.id) ?? 0;
                const remaining = product.stock - inCart;
                return (
                  <div key={product.id} className="catalog-item">
                    <div>
                      <div className="product-cell-name">{product.name}</div>
                      <div className="muted-text" style={{ marginTop: "3px" }}>
                        {product.category}
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <strong>{formatCurrency(product.selling_price)}</strong>
                      <StatusBadge
                        stock={product.stock}
                        lowStockThreshold={product.low_stock_threshold}
                      />
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <span className="muted-text">{product.stock} in stock</span>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={remaining <= 0}
                        onClick={() => addToCart(product, 1)}
                      >
                        <Plus size={13} />
                        {remaining <= 0 ? "Out of Stock" : "Add"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="card" aria-label="Billing cart">
          <div className="card-title-row">
            <h2>Current Bill ({cart.length})</h2>
            {cart.length > 0 ? (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setCart([])}
              >
                Clear
              </button>
            ) : null}
          </div>

          {cart.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              tone="emerald"
              title="Cart is empty"
              description="Tap + Add on any product or use a voice command above to start billing."
            />
          ) : (
            <>
              <div className="cart-list">
                {cart.map((line) => (
                  <div key={line.product.id} className="cart-row">
                    <div>
                      <div className="product-cell-name">
                        {line.product.name}
                      </div>
                      <div className="muted-text">
                        {formatCurrency(line.product.selling_price)} each
                      </div>
                    </div>

                    <div className="cart-qty-controls">
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() =>
                          updateCartQty(line.product.id, line.quantity - 1)
                        }
                      >
                        <Minus size={12} />
                      </button>
                      <strong style={{ minWidth: "24px", textAlign: "center" }}>
                        {line.quantity}
                      </strong>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() =>
                          updateCartQty(line.product.id, line.quantity + 1)
                        }
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn--delete btn--sm"
                        onClick={() => removeFromCart(line.product.id)}
                        aria-label={`Remove ${line.product.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="form-field" style={{ marginTop: "14px" }}>
                <span>Payment Method</span>
                <select
                  className="select"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </label>

              <div className="cart-total-bar">
                <span>Total</span>
                <span>{formatCurrency(totalAmount)}</span>
              </div>

              <button
                type="button"
                className="btn btn--primary"
                style={{ width: "100%", marginTop: "8px" }}
                disabled={checkingOut}
                onClick={() => void handleCheckout()}
              >
                <CheckCircle2 size={16} />
                {checkingOut ? "Processing..." : "Complete Checkout"}
              </button>
            </>
          )}
        </aside>
      </section>
    </div>
  );
}
