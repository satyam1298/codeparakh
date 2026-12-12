import type { SampleSnippet } from '../../shared/types.js';

export const SAMPLE_SNIPPETS: SampleSnippet[] = [
  {
    id: 'ts-cart-bug',
    title: 'TypeScript Shopping Cart & Async Bug',
    language: 'typescript',
    filename: 'checkout.ts',
    description: 'Missing closing brace, off-by-one discount flaw, mutating shared array, and unhandled promise.',
    code: `interface CartItem {
  id: string;
  price: number;
  qty: number;
}

async function applyCoupon(code: string) {
  const res = await fetch('/api/coupons?code=' + code);
  return res.json();
}

export async function calculateTotal(items: CartItem[], couponCode?: string) {
  let subtotal = 0;
  for (let i = 0; i <= items.length; i++) {
    subtotal += items[i].price * items[i].qty;
  }

  if (couponCode) {
    const discount = applyCoupon(couponCode);
    if (discount.percent > 0) {
      subtotal = subtotal - (subtotal * discount.percent) / 100;
    }
  }

  return Math.round(subtotal * 100) / 100;
`,
  },
  {
    id: 'py-auth-sql',
    title: 'Python Auth & SQL Injection Flaw',
    language: 'python',
    filename: 'auth_service.py',
    description: 'Missing colon syntax error, SQL injection vulnerability, mutable default argument, and plaintext check.',
    code: `import sqlite3

def get_user_orders(db_path, username, cache=[]):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    query = f"SELECT id, total FROM orders WHERE username = '{username}'"
    cursor.execute(query)
    rows = cursor.fetchall()
    cache.append(username)
    return rows

def main(username, password)
    if username == "admin" and password == "secret123":
        orders = get_user_orders("app.db", username)
        print("Loaded orders:", len(orders))
    else:
        print("Access denied")
`,
  },
  {
    id: 'js-react-stale',
    title: 'JavaScript Async Search & XSS Risk',
    language: 'javascript',
    filename: 'searchWidget.js',
    description: 'Uses eval, innerHTML XSS flaw, loose equality, and unclosed parenthesis.',
    code: `function renderResults(container, query, items) {
  let html = "<h3>Results for: " + query + "</h3><ul>";
  for (var i = 0; i < items.length; i++) {
    if (items[i].score == null) continue;
    html += "<li>" + items[i].title + "</li>";
  }
  html += "</ul>";
  container.innerHTML = html;
}

function evaluateFilter(expr, item) {
  return eval(expr);
}

export function main(inputEl, outputEl, dataset) {
  const q = inputEl.value.trim();
  const filtered = dataset.filter((item) => evaluateFilter("item.active", item);
  renderResults(outputEl, q, filtered);
}
`,
  },
  {
    id: 'cpp-mem-leak',
    title: 'C++ Pointer Leak & Missing Semicolon',
    language: 'cpp',
    filename: 'buffer_processor.cpp',
    description: 'Missing semicolon, out-of-bounds loop, raw new[] memory leak, and division by zero risk.',
    code: `#include <iostream>

int computeAverage(int* arr, int count) {
    int sum = 0;
    for (int i = 0; i <= count; i++) {
        sum += arr[i];
    }
    return sum / count;
}

int main() {
    int n = 5;
    int* data = new int[n]{10, 20, 30, 40, 50}
    int avg = computeAverage(data, n);
    std::cout << "Average: " << avg << std::endl;
    return 0;
}
`,
  },
];
