"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Transaction = Record<string, unknown>;

type CustomerBooking = {
  id: string;
  eventName: string;
  bookingDate: string;
  ticketType: string;
  quantity: number;
  totalPrice: number;
  status: string;
};

type Customer = {
  key: string;
  name: string;
  phone: string;
  bookings: CustomerBooking[];
  ticketCount: number;
  totalSpent: number;
  lastBooking: string;
};

function valueFor(transaction: Transaction, ...keys: string[]) {
  const actualKey = Object.keys(transaction).find((key) =>
    keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())
  );
  return actualKey ? transaction[actualKey] : undefined;
}

function textFor(transaction: Transaction, ...keys: string[]) {
  const value = valueFor(transaction, ...keys);
  return value === null || value === undefined ? "" : String(value).trim();
}

function numberFor(transaction: Transaction, ...keys: string[]) {
  const value = Number(valueFor(transaction, ...keys));
  return Number.isFinite(value) ? value : 0;
}

function formatCurrency(value: number) {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", { month: "numeric", day: "numeric", year: "numeric" }).format(date);
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function buildCustomers(transactions: Transaction[]): Customer[] {
  const customers = new Map<string, Customer>();

  transactions.forEach((transaction, index) => {
    const name = textFor(transaction, "customerName", "ticketHolder", "name") || "Unknown customer";
    const phone = textFor(transaction, "customerContact", "ticketHolderPhone", "paymentPhone", "contact");
    const normalizedPhone = phone.replace(/\D/g, "");
    const key = normalizedPhone ? `phone:${normalizedPhone}` : `name:${name.toLowerCase()}`;
    const customer = customers.get(key) ?? {
      key,
      name,
      phone,
      bookings: [],
      ticketCount: 0,
      totalSpent: 0,
      lastBooking: "",
    };
    const bookingDate = textFor(transaction, "bookingDateTime", "issuedDate", "createdDate");
    const quantity = numberFor(transaction, "quantity", "qty") || 1;

    customer.bookings.push({
      id: textFor(transaction, "id", "voucherId", "txn_id") || `${key}-${index}`,
      eventName: textFor(transaction, "eventName", "event_name", "event") || "Event details unavailable",
      bookingDate,
      ticketType: textFor(transaction, "ticketType", "ticket_type") || "Ticket",
      quantity,
      totalPrice: numberFor(transaction, "totalPrice", "totalAmount"),
      status: String(transaction.status ?? transaction.state ?? transaction.lastStateDesc ?? "").toLowerCase().includes("redeem")
        ? "Redeemed"
        : "Booked",
    });
    customer.ticketCount += quantity;
    customer.totalSpent += numberFor(transaction, "totalPrice", "totalAmount");

    const existingDate = customer.lastBooking ? new Date(customer.lastBooking).getTime() : 0;
    const currentDate = bookingDate ? new Date(bookingDate).getTime() : 0;
    if (Number.isFinite(currentDate) && currentDate > existingDate) {
      customer.lastBooking = bookingDate;
    }

    customers.set(key, customer);
  });

  return [...customers.values()]
    .map((customer) => ({
      ...customer,
      bookings: customer.bookings.sort((first, second) => new Date(second.bookingDate).getTime() - new Date(first.bookingDate).getTime()),
    }))
    .sort((first, second) => second.totalSpent - first.totalSpent);
}

export default function CustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCustomers() {
      try {
        const response = await fetch(`/api/event/get_saved_event_txns?t=${Date.now()}`, { cache: "no-store" });
        const payload = await response.json().catch(() => null);
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (!response.ok || payload?.success !== true || !Array.isArray(payload.data)) {
          throw new Error(payload?.error || "Unable to load customer data.");
        }

        if (active) {
          const nextCustomers = buildCustomers(payload.data as Transaction[]);
          setCustomers(nextCustomers);
          setSelectedKey(nextCustomers[0]?.key ?? "");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load customer data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadCustomers();
    return () => {
      active = false;
    };
  }, [router]);

  const normalizedSearch = search.trim().toLowerCase();
  const filteredCustomers = customers.filter((customer) =>
    !normalizedSearch || customer.name.toLowerCase().includes(normalizedSearch) || customer.phone.toLowerCase().includes(normalizedSearch)
  );
  const selectedCustomer = filteredCustomers.find((customer) => customer.key === selectedKey) ?? filteredCustomers[0] ?? null;
  const repeatCustomers = customers.filter((customer) => customer.bookings.length > 1).length;

  return (
    <div className="customers-page">
      <header className="customers-page-header">
        <h1>Your <span>Customers</span></h1>
        <p>{customers.length.toLocaleString()} ticket buyers · {repeatCustomers.toLocaleString()} have booked more than once.</p>
      </header>

      {loading ? (
        <div className="customers-state" role="status">Loading customers...</div>
      ) : error ? (
        <div className="customers-state customers-error" role="alert">{error}</div>
      ) : (
        <div className="customers-workspace">
          <section className="customers-list-panel" aria-label="Customer list">
            <label className="customers-search">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or phone..."
                aria-label="Search customers by name or phone"
              />
            </label>

            <div className="customers-table-scroll">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Bookings</th>
                    <th>Tickets</th>
                    <th>Total spent</th>
                    <th>Last booking</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td className="customers-no-results" colSpan={5}>
                        {customers.length === 0 ? "No customers in the current transaction data." : "No customers match your search."}
                      </td>
                    </tr>
                  ) : filteredCustomers.map((customer) => (
                    <tr
                      key={customer.key}
                      className={selectedCustomer?.key === customer.key ? "is-selected" : ""}
                      tabIndex={0}
                      aria-pressed={selectedCustomer?.key === customer.key}
                      onClick={() => setSelectedKey(customer.key)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedKey(customer.key);
                        }
                      }}
                    >
                      <td className="customers-person-cell">
                        <strong>{customer.name}</strong>
                        <span>{customer.phone || "Phone unavailable"}</span>
                      </td>
                      <td>{customer.bookings.length}</td>
                      <td>{customer.ticketCount}</td>
                      <td className="customers-spend">{formatCurrency(customer.totalSpent)}</td>
                      <td>{customer.lastBooking ? formatDate(customer.lastBooking) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {selectedCustomer && (
            <aside className="customer-detail-panel" aria-label={`Details for ${selectedCustomer.name}`}>
              <div className="customer-profile">
                <div className="customer-avatar" aria-hidden="true">{initials(selectedCustomer.name)}</div>
                <div className="customer-profile-copy">
                  <h2>{selectedCustomer.name}</h2>
                  <p>{selectedCustomer.phone || "Phone unavailable"}</p>
                </div>
              </div>

              <div className="customer-lifetime-stats">
                <div><span>Lifetime spend</span><strong>{formatCurrency(selectedCustomer.totalSpent)}</strong></div>
                <div><span>Bookings</span><strong>{selectedCustomer.bookings.length}</strong></div>
                <div><span>Tickets</span><strong>{selectedCustomer.ticketCount}</strong></div>
              </div>

              <div className="customer-history">
                <h3>Booking history</h3>
                {selectedCustomer.bookings.length === 0 ? (
                  <p className="customer-history-empty">No bookings found.</p>
                ) : selectedCustomer.bookings.map((booking) => (
                  <article className="customer-booking" key={booking.id}>
                    <div className="customer-booking-main">
                      <strong>{booking.eventName}</strong>
                      <span>{formatDate(booking.bookingDate)} · {booking.quantity} × {booking.ticketType}</span>
                    </div>
                    <div className="customer-booking-meta">
                      <strong>{formatCurrency(booking.totalPrice)}</strong>
                      <span className={`customer-booking-status ${booking.status.toLowerCase().includes("redeem") ? "is-redeemed" : ""}`}>
                        {booking.status}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}