"use client";

import * as React from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Plus, Trash2, Receipt } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { useCustomerDropdown } from "@/hooks/use-customer-dropdown";
import type { Customer, Product, LedgerAccount, Quotation } from "@/lib/types";

const itemSchema = z.object({
  product_id: z.number().optional().nullable(),
  product_name: z.string().min(1, "Product name required"),
  hsn_code: z.string().optional(),
  quantity: z.number().int().positive("Qty > 0"),
  unit_price: z.number().min(0, "Price >= 0"),
});

const formSchema = z.object({
  customer_id: z.number().nullable().optional(),
  customer_name: z.string().min(1, "Customer name is required"),
  customer_phone: z.string().optional(),
  customer_email: z.string().optional(),
  customer_address: z.string().optional(),
  customer_gst_number: z.string().optional(),
  tax_type: z.enum(["cgst_sgst", "igst", "none"]),
  tax_percent: z.number().min(0),
  bill_date: z.string().min(1, "Date is required"),
  items: z.array(itemSchema).min(1, "Add at least one item"),
  tax_amount: z.number().min(0),
  discount_amount: z.number().min(0),
  paid_amount: z.number().min(0),
  payment_status: z.enum(["paid", "unpaid", "partial"]),
  payment_method: z.enum(["cash", "bank", "credit", "other"]),
  notes: z.string().optional(),
  dispatched_from: z.string().optional(),
  book_to: z.string().optional(),
  transport: z.string().optional(),
  gr_no: z.string().optional(),
  vehicle_no: z.string().optional(),
  dispute_note: z.string().optional(),
  account_id: z.number().nullable().optional(),
  record_stock_out: z.boolean(),
});

type FormValues = z.infer<typeof formSchema>;

export function GenerateBillDialog({
  open,
  onOpenChange,
  initialProduct,
  initialQuantity = 1,
  initialQuotation,
  skipStockDeduction = false,
  onSaved,
  onCloseUnsaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProduct?: Product | null;
  initialQuantity?: number;
  initialQuotation?: Quotation | null;
  skipStockDeduction?: boolean;
  onSaved?: () => void;
  onCloseUnsaved?: () => void;
}) {
  const {
    customers,
    seedCustomers,
    searching: searchingCustomers,
    handleSearchChange: handleCustomerSearchChange,
  } = useCustomerDropdown({ limit: 30 });
  const [selectedCustomerFallback, setSelectedCustomerFallback] = React.useState<SearchableOption | null>(null);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [ledgerAccounts, setLedgerAccounts] = React.useState<LedgerAccount[]>([]);
  const [loadingOptions, setLoadingOptions] = React.useState(false);
  const submittedRef = React.useRef(false);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      customer_id: null,
      customer_name: "",
      customer_phone: "",
      customer_email: "",
      customer_address: "",
      customer_gst_number: "",
      tax_type: "igst",
      tax_percent: 18,
      bill_date: new Date().toISOString().slice(0, 10),
      items: [
        {
          product_id: initialProduct?.id ?? null,
          product_name: initialProduct?.name ?? "",
          quantity: initialQuantity,
          unit_price: Number(initialProduct?.price ?? 0),
        },
      ],
      tax_amount: 0,
      discount_amount: 0,
      paid_amount: 0,
      payment_status: "paid",
      payment_method: "cash",
      notes: "",
      dispatched_from: "",
      book_to: "",
      transport: "",
      gr_no: "",
      vehicle_no: "",
      dispute_note: "",
      account_id: null,
      record_stock_out: !skipStockDeduction,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  const watchedItems = watch("items");
  const watchedTaxType = watch("tax_type") || "igst";
  const watchedTaxPercent = watch("tax_percent") ?? 18;
  const watchedTax = watch("tax_amount") || 0;
  const watchedDiscount = watch("discount_amount") || 0;
  const watchedStatus = watch("payment_status");

  const subtotal = watchedItems.reduce((sum, item) => sum + (item.quantity || 0) * (item.unit_price || 0), 0);

  const [taxPresetKey, setTaxPresetKey] = React.useState<string>("igst_18");

  function deriveTaxPresetKey(taxType: string | null | undefined, taxPercent: number | null | undefined): string {
    const type = taxType || "igst";
    const rate = Number(taxPercent) || 18;
    if (type === "none") return "none";
    if (type === "cgst_sgst") return `cgst_sgst_${rate}`;
    return `igst_${rate}`;
  }

  function handleSelectTaxPreset(key: string) {
    setTaxPresetKey(key);
    if (key === "none") {
      setValue("tax_type", "none");
      setValue("tax_percent", 0);
      setValue("tax_amount", 0);
    } else if (key === "custom") {
      setValue("tax_type", "igst");
    } else {
      const parts = key.split("_");
      const rate = Number(parts[parts.length - 1]);
      const type = key.startsWith("cgst_sgst") ? "cgst_sgst" : "igst";
      setValue("tax_type", type);
      setValue("tax_percent", rate);
      const calculated = Math.round((subtotal * rate) / 100);
      setValue("tax_amount", calculated);
    }
  }

  React.useEffect(() => {
    if (taxPresetKey !== "none" && taxPresetKey !== "custom") {
      const parts = taxPresetKey.split("_");
      const rate = Number(parts[parts.length - 1]);
      const calculated = Math.round((subtotal * rate) / 100);
      setValue("tax_amount", calculated);
    }
  }, [subtotal, taxPresetKey, setValue]);

  const grandTotal = Math.max(0, subtotal + Number(watchedTax) - Number(watchedDiscount));

  React.useEffect(() => {
    if (open) {
      submittedRef.current = false;
      setLoadingOptions(true);

      const loadQuotation = initialQuotation
        ? (initialQuotation.items && initialQuotation.items.length > 0
            ? Promise.resolve(initialQuotation)
            : fetch(`/api/quotations/${initialQuotation.id}`).then((r) => (r.ok ? r.json() : initialQuotation)))
        : Promise.resolve(null);

      const custParams = new URLSearchParams({ mode: "dropdown", limit: "30" });
      if (initialQuotation?.customer_id) custParams.set("include_id", String(initialQuotation.customer_id));

      Promise.all([
        fetch(`/api/customers?${custParams.toString()}`).then((r) => (r.ok ? r.json() : { data: [] })),
        fetch("/api/products?mode=dropdown").then((r) => (r.ok ? r.json() : { data: [] })),
        fetch("/api/ledger-accounts?mode=dropdown&types=cash,bank,debtor").then((r) => (r.ok ? r.json() : [])),
        fetch("/api/settings").then((r) => (r.ok ? r.json() : null)),
        loadQuotation,
      ])
        .then(([cRes, pRes, laRes, sRes, qData]) => {
          seedCustomers(cRes.data || []);
          setProducts(pRes.data || []);
          if (Array.isArray(laRes)) {
            setLedgerAccounts(laRes);
          }

          if (qData) {
            const qItems = (qData.items && qData.items.length > 0)
              ? qData.items.map((i: any) => ({
                  product_id: i.product_id ?? null,
                  product_name: i.product_name ?? "",
                  hsn_code: i.hsn_code ?? "",
                  quantity: Number(i.quantity) || 1,
                  unit_price: Number(i.unit_price) || 0,
                }))
              : [
                  {
                    product_id: null,
                    product_name: "Quotation Item",
                    hsn_code: "",
                    quantity: 1,
                    unit_price: Number(qData.total_amount || qData.quotation_amount || 0),
                  },
                ];

            const qSubtotal = qItems.reduce((sum: number, item: any) => sum + item.quantity * item.unit_price, 0);
            const qTax = Number(qData.tax_amount) || 0;
            const qDisc = Number(qData.discount_amount) || 0;
            const qTotal = Math.max(0, qSubtotal + qTax - qDisc);

            reset({
              customer_id: qData.customer_id ?? null,
              customer_name: qData.customer_name ?? "",
              customer_phone: qData.customer_phone ?? "",
              customer_email: "",
              customer_address: qData.customer_address ?? "",
              customer_gst_number: qData.customer_gst_number ?? "",
              tax_type: qData.tax_type ?? "igst",
              tax_percent: Number(qData.tax_percent) || 18,
              bill_date: new Date().toISOString().slice(0, 10),
              items: qItems,
              tax_amount: qTax,
              discount_amount: qDisc,
              paid_amount: qTotal,
              payment_status: "paid",
              payment_method: "cash",
              notes: qData.notes || (qData.quotation_number ? `Generated from Quotation ${qData.quotation_number}` : ""),
              dispatched_from: qData.dispatched_from || "",
              book_to: qData.book_to || "",
              transport: qData.transport || "",
              gr_no: qData.gr_no || "",
              vehicle_no: qData.vehicle_no || "",
              dispute_note: qData.dispute_note || sRes?.dispute_note || "",
              account_id: null,
              record_stock_out: !skipStockDeduction,
            });
            setTaxPresetKey(deriveTaxPresetKey(qData.tax_type, qData.tax_percent));
            if (qData.customer_id && qData.customer_name) {
              setSelectedCustomerFallback({
                value: String(qData.customer_id),
                label: qData.customer_name,
                sublabel: qData.customer_phone || undefined,
              });
            }
          } else {
            setSelectedCustomerFallback(null);
            reset({
              customer_id: null,
              customer_name: "",
              customer_phone: "",
              customer_email: "",
              customer_address: "",
              customer_gst_number: "",
              tax_type: "igst",
              tax_percent: 18,
              bill_date: new Date().toISOString().slice(0, 10),
              items: [
                {
                  product_id: initialProduct?.id ?? null,
                  product_name: initialProduct?.name ?? "",
                  hsn_code: initialProduct?.hsn_code ?? initialProduct?.sku ?? "",
                  quantity: initialQuantity,
                  unit_price: Number(initialProduct?.price ?? 0),
                },
              ],
              tax_amount: 0,
              discount_amount: 0,
              paid_amount: 0,
              payment_status: "paid",
              payment_method: "cash",
              notes: initialProduct ? `Generated on stock removal for ${initialProduct.name}` : "",
              dispatched_from: "",
              book_to: "",
              transport: "",
              gr_no: "",
              vehicle_no: "",
              dispute_note: sRes?.dispute_note || "",
              account_id: null,
              record_stock_out: !skipStockDeduction,
            });
            setTaxPresetKey("igst_18");
          }
        })
        .finally(() => setLoadingOptions(false));
    }
  }, [open, reset, initialProduct, initialQuantity, initialQuotation, skipStockDeduction, seedCustomers]);

  // Keep paid amount synced when grandTotal changes if status is "paid"
  React.useEffect(() => {
    if (watchedStatus === "paid") {
      setValue("paid_amount", grandTotal);
    } else if (watchedStatus === "unpaid") {
      setValue("paid_amount", 0);
    }
  }, [grandTotal, watchedStatus, setValue]);

  // Derive selected customer_id as string for SearchableSelect
  const watchedCustomerId = watch("customer_id");

  function handleSelectCustomer(val: string | null) {
    if (!val) {
      setValue("customer_id", null);
      setSelectedCustomerFallback(null);
      return;
    }
    const custId = parseInt(val, 10);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setValue("customer_id", found.id);
      setValue("customer_name", found.name);
      setValue("customer_phone", found.phone || "");
      setValue("customer_email", found.email || "");
      setValue("customer_address", found.address || "");
      setSelectedCustomerFallback({
        value: String(found.id),
        label: found.name,
        sublabel: found.phone || undefined,
      });
    }
  }

  // Track selected product per item for SearchableSelect
  function handleSelectProduct(index: number, val: string | null) {
    if (!val) {
      setValue(`items.${index}.product_id`, null);
      return;
    }
    const pId = parseInt(val, 10);
    const found = products.find((p) => p.id === pId);
    if (found) {
      setValue(`items.${index}.product_id`, found.id);
      setValue(`items.${index}.product_name`, found.name);
      if (found.hsn_code || found.sku) {
        setValue(`items.${index}.hsn_code`, found.hsn_code || found.sku || "");
      }
      setValue(`items.${index}.unit_price`, Number(found.price));
    }
  }

  async function onSubmit(values: FormValues) {
    try {
      const payload = {
        ...values,
        tax_amount: Number(values.tax_amount) || 0,
        discount_amount: Number(values.discount_amount) || 0,
        paid_amount: Number(values.paid_amount) || 0,
        items: values.items.map((item) => ({
          ...item,
          quantity: Number(item.quantity) || 1,
          unit_price: Number(item.unit_price) || 0,
          total_price: (Number(item.quantity) || 1) * (Number(item.unit_price) || 0),
        })),
      };
      const res = await fetch("/api/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate bill");

      if (initialQuotation?.id) {
        await fetch(`/api/quotations/${initialQuotation.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quotation_status: "accepted" }),
        }).catch(() => {});
      }

      toast.success(`Bill #${data.bill_number} generated successfully!`);
      submittedRef.current = true;
      onOpenChange(false);
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  function handleOpenChange(newOpen: boolean) {
    if (!newOpen && !submittedRef.current && initialProduct && onCloseUnsaved) {
      onCloseUnsaved();
    }
    onOpenChange(newOpen);
  }

  // Build options for SearchableSelect
  const customerOptions = customers.map((c) => ({
    value: String(c.id),
    label: c.name,
    sublabel: c.phone || undefined,
  }));

  const productOptions = products.map((p) => ({
    value: String(p.id),
    label: p.name,
    sublabel: `₹${p.price}`,
  }));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-semibold text-lg text-foreground">
            <Receipt className="size-5 text-primary" /> Generate Bill / Invoice
          </DialogTitle>
          <DialogDescription>
            Record customer purchase details, generate an official bill, and optionally sync with Balance Sheet.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6 py-2">
          {/* Customer Selection */}
          <div className="rounded-lg border p-4 bg-muted/20 flex flex-col gap-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground" style={{ fontFamily: "'Roboto', system-ui, sans-serif" }}>Customer Info</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="existing_customer">Select Existing Customer</Label>
                <SearchableSelect
                  options={customerOptions}
                  value={watchedCustomerId ? String(watchedCustomerId) : null}
                  selectedOptionFallback={selectedCustomerFallback}
                  loading={searchingCustomers}
                  onSearchChange={(q) => handleCustomerSearchChange(q, watchedCustomerId)}
                  onValueChange={handleSelectCustomer}
                  placeholder={loadingOptions ? "Loading customers..." : "Search & choose customer..."}
                  searchPlaceholder="Type name or phone..."
                  emptyLabel="No customer found."
                  disabled={loadingOptions}
                  triggerClassName="h-9 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer_name">Customer Name *</Label>
                <Input id="customer_name" {...register("customer_name")} placeholder="Full Name" />
                {errors.customer_name && <p className="text-xs text-destructive">{errors.customer_name.message}</p>}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer_phone">Phone</Label>
                <Input id="customer_phone" {...register("customer_phone")} placeholder="+91..." />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer_address">Billing Address</Label>
                <Input id="customer_address" {...register("customer_address")} placeholder="City, State, Pin Code..." />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="customer_gst_number">Customer GSTIN (Optional)</Label>
                <Input id="customer_gst_number" className="font-mono uppercase text-xs" {...register("customer_gst_number")} placeholder="e.g. 27AAAAA0000A1Z5" />
              </div>
            </div>

            {/* Transport & Shipping Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-border/40">
              <div className="flex flex-col gap-1">
                <Label htmlFor="dispatched_from" className="text-xs font-medium">Dispatched From: </Label>
                <Input id="dispatched_from" {...register("dispatched_from")} placeholder="e.g. Warehouse" className="h-8 text-xs" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="book_to" className="text-xs font-medium">Book To</Label>
                <Input id="book_to" {...register("book_to")} placeholder="e.g. GUWAHATI CITY" className="h-8 text-xs" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="transport" className="text-xs font-medium">Transport</Label>
                <Input id="transport" {...register("transport")} placeholder="e.g. VRL GUWAHATI" className="h-8 text-xs" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="gr_no" className="text-xs font-medium">GR. No.</Label>
                <Input id="gr_no" {...register("gr_no")} placeholder="e.g. INV-2026-0030" className="h-8 text-xs font-mono" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="vehicle_no" className="text-xs font-medium">Vehicle No.</Label>
                <Input id="vehicle_no" {...register("vehicle_no")} placeholder="e.g. MH31-1234" className="h-8 text-xs font-mono" />
              </div>
            </div>
          </div>

          {/* Date & Line Items */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground" style={{ fontFamily: "'Roboto', system-ui, sans-serif" }}>Product Items</h3>
              <div className="flex items-center gap-2">
                <Label htmlFor="bill_date" className="text-xs">Bill Date:</Label>
                <DatePicker
                  className="w-36 h-8 text-xs"
                  value={watch("bill_date")}
                  onChange={(val) => setValue("bill_date", val, { shouldValidate: true })}
                />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {fields.map((field, index) => {
                const qty = watch(`items.${index}.quantity`) || 0;
                const price = watch(`items.${index}.unit_price`) || 0;
                const rowTotal = qty * price;
                const currentProductId = watch(`items.${index}.product_id`);

                return (
                  <div key={field.id} className="relative rounded-lg border border-border/80 bg-background/60 p-3 shadow-xs hover:border-primary/40 transition-colors">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-border/40">
                      <span className="text-[11px] font-semibold text-muted-foreground">Item #{index + 1}</span>
                      {fields.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-destructive hover:bg-destructive/10"
                          onClick={() => remove(index)}
                        >
                          <Trash2 className="size-3 mr-1" /> Remove
                        </Button>
                      )}
                    </div>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-4 flex flex-col gap-1.5">
                        <Label className="text-xs font-medium">Select Product</Label>
                        <SearchableSelect
                          options={productOptions}
                          value={currentProductId ? String(currentProductId) : null}
                          onValueChange={(val) => handleSelectProduct(index, val)}
                          placeholder={loadingOptions ? "Loading..." : "Search catalog product..."}
                          searchPlaceholder="Type product name..."
                          emptyLabel="No product found."
                          disabled={loadingOptions}
                          triggerClassName="h-9 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 flex flex-col gap-1.5">
                        <Label className="text-xs font-medium">Item Name / Desc *</Label>
                        <Input className="h-9 text-xs" {...register(`items.${index}.product_name`)} placeholder="Custom item name" />
                      </div>

                      <div className="sm:col-span-2 flex flex-col gap-1.5">
                        <Label className="text-xs font-medium">HSN Code</Label>
                        <Input
                          className="h-9 text-xs font-mono uppercase"
                          {...register(`items.${index}.hsn_code`)}
                          placeholder="HSN / SKU"
                        />
                      </div>

                      <div className="sm:col-span-1 flex flex-col gap-1.5">
                        <Label className="text-xs font-medium">Qty</Label>
                        <Input
                          type="number"
                          min={1}
                          className="h-9 text-xs text-center"
                          {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                        />
                      </div>

                      <div className="sm:col-span-2 flex flex-col gap-1.5">
                        <div className="flex justify-between items-center">
                          <Label className="text-xs font-medium">Unit Price (₹)</Label>
                          <span className="text-[10px] text-muted-foreground font-mono">₹{rowTotal.toLocaleString("en-IN")}</span>
                        </div>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          className="h-9 text-xs text-right font-mono"
                          {...register(`items.${index}.unit_price`, { valueAsNumber: true })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit gap-1.5 text-xs self-start"
              onClick={() => append({ product_id: null, product_name: "", hsn_code: "", quantity: 1, unit_price: 0 })}
            >
              <Plus className="size-3.5" /> Add Product Item
            </Button>
          </div>

          {/* Payment & Totals */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 border-t pt-4">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground" style={{ fontFamily: "'Roboto', system-ui, sans-serif" }}>Payment Details</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Payment Status</Label>
                  <Select
                    value={watchedStatus}
                    onValueChange={(val) => setValue("payment_status", val as any)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid">Paid</SelectItem>
                      <SelectItem value="unpaid">Unpaid / Credit</SelectItem>
                      <SelectItem value="partial">Partial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Payment Method</Label>
                  <Select
                    defaultValue="cash"
                    onValueChange={(val) => setValue("payment_method", val as any)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="bank">Bank / UPI</SelectItem>
                      <SelectItem value="credit">Credit / Debtor</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {ledgerAccounts.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs">Sync with Balance Sheet Account</Label>
                  <Select onValueChange={(val) => setValue("account_id", val === "none" ? null : parseInt(val, 10))}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Record in Ledger... (Optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-- Don't record in Ledger --</SelectItem>
                      {ledgerAccounts.map((a) => (
                        <SelectItem key={a.id} value={String(a.id)}>
                          {a.name} ({a.type.toUpperCase()})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="notes" className="text-xs">Notes / Terms</Label>
                <Textarea id="notes" className="text-xs" {...register("notes")} placeholder="Thank you for your business..." />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="dispute_note" className="text-xs font-medium">Attachment / Jurisdiction Note</Label>
                <Input id="dispute_note" className="text-xs" {...register("dispute_note")} placeholder="ALL DISPUTES SUBJECT TO NAGPUR JURISDICTION" />
              </div>
            </div>

            {/* Calculations Box */}
            <div className="rounded-lg border p-4 bg-muted/10 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Subtotal:</span>
                  <span className="font-mono font-medium text-foreground">₹{subtotal.toLocaleString("en-IN")}</span>
                </div>

                {/* Single Simple GST Tax Selector */}
                <div className="flex items-center justify-between gap-2 border-t border-b py-2.5 my-1">
                  <Label className="text-xs font-semibold text-foreground">Select GST Tax Rate:</Label>
                  <Select value={taxPresetKey} onValueChange={handleSelectTaxPreset}>
                    <SelectTrigger className="h-8 text-xs w-60 font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="igst_18">🌐 IGST 18% (Most Cases)</SelectItem>
                      <SelectItem value="cgst_sgst_18">🏢 CGST 9% + SGST 9% (Intra-State)</SelectItem>
                      <SelectItem value="igst_5">🌐 IGST 5%</SelectItem>
                      <SelectItem value="cgst_sgst_5">🏢 CGST 2.5% + SGST 2.5%</SelectItem>
                      <SelectItem value="igst_12">🌐 IGST 12%</SelectItem>
                      <SelectItem value="cgst_sgst_12">🏢 CGST 6% + SGST 6%</SelectItem>
                      <SelectItem value="igst_28">🌐 IGST 28%</SelectItem>
                      <SelectItem value="cgst_sgst_28">🏢 CGST 14% + SGST 14%</SelectItem>
                      <SelectItem value="none">❌ No Tax (0%)</SelectItem>
                      <SelectItem value="custom">✏️ Custom Tax (₹)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="tax_amount" className="text-xs text-muted-foreground">Tax Total (₹):</Label>
                  <Input
                    id="tax_amount"
                    type="number"
                    min={0}
                    className="w-28 h-8 text-xs text-right font-mono"
                    {...register("tax_amount", { valueAsNumber: true })}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="discount_amount" className="text-xs text-muted-foreground">Discount (₹):</Label>
                  <Input
                    id="discount_amount"
                    type="number"
                    min={0}
                    className="w-28 h-8 text-xs text-right font-mono"
                    {...register("discount_amount", { valueAsNumber: true })}
                  />
                </div>

                <div className="border-t pt-2 flex justify-between text-sm font-bold">
                  <span>Grand Total:</span>
                  <span className="font-mono text-primary text-base">₹{grandTotal.toLocaleString("en-IN")}</span>
                </div>

                {watchedStatus === "partial" && (
                  <div className="flex items-center justify-between gap-2 border-t pt-2">
                    <Label htmlFor="paid_amount" className="text-xs text-muted-foreground">Amount Paid (₹):</Label>
                    <Input
                      id="paid_amount"
                      type="number"
                      min={0}
                      className="w-28 h-8 text-xs text-right font-mono"
                      {...register("paid_amount", { valueAsNumber: true })}
                    />
                  </div>
                )}
              </div>

              <DialogFooter className="mt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSubmitting}>
                  {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                  Create &amp; Issue Bill
                </Button>
              </DialogFooter>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
