"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Loader2,
  Save,
  FileText,
  User,
  Truck,
  Calculator,
  Receipt,
  FileCheck,
  CreditCard,
  Building,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { useCustomerDropdown } from "@/hooks/use-customer-dropdown";
import type { Customer, Product, LedgerAccount } from "@/lib/types";

const itemSchema = z.object({
  product_id: z.number().nullable().optional(),
  product_name: z.string().min(1, "Product name is required"),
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

export function BillForm({ billId }: { billId?: string | number } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefillQuotationId = searchParams?.get("quotation_id");
  const prefillCustomerId = searchParams?.get("customer_id");
  const prefillProductId = searchParams?.get("product_id");
  const prefillQuantity = searchParams?.get("quantity");

  const {
    customers,
    seedCustomers,
    searching: searchingCustomers,
    handleSearchChange: handleCustomerSearchChange,
  } = useCustomerDropdown({ limit: 30 });
  const [selectedCustomerFallback, setSelectedCustomerFallback] = React.useState<SearchableOption | null>(null);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [ledgerAccounts, setLedgerAccounts] = React.useState<LedgerAccount[]>([]);
  const [loadingOptions, setLoadingOptions] = React.useState(true);
  const [isDesktop, setIsDesktop] = React.useState(true);

  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setIsDesktop(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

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
      customer_id: prefillCustomerId ? Number(prefillCustomerId) : null,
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
          product_id: prefillProductId ? Number(prefillProductId) : null,
          product_name: "",
          hsn_code: "",
          quantity: prefillQuantity ? Number(prefillQuantity) : 1,
          unit_price: 0,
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
      record_stock_out: true,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  const watchedItems = watch("items") || [];
  const watchedTaxAmount = watch("tax_amount") || 0;
  const watchedDiscount = watch("discount_amount") || 0;
  const watchedPaidAmount = watch("paid_amount") || 0;
  const watchedPaymentStatus = watch("payment_status");
  const watchedCustomerId = watch("customer_id");

  const subtotal = watchedItems.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0), 0);
  const grandTotal = Math.max(0, subtotal + Number(watchedTaxAmount) - Number(watchedDiscount));
  const remainingDue = Math.max(0, grandTotal - Number(watchedPaidAmount));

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

  const prevSubtotalRef = React.useRef<number>(subtotal);
  const prevPresetRef = React.useRef<string>(taxPresetKey);

  React.useEffect(() => {
    if (prevSubtotalRef.current !== subtotal || prevPresetRef.current !== taxPresetKey) {
      prevSubtotalRef.current = subtotal;
      prevPresetRef.current = taxPresetKey;
      if (taxPresetKey !== "none") {
        const parts = taxPresetKey.split("_");
        const rate = Number(parts[parts.length - 1]);
        const calculated = Math.round((subtotal * rate) / 100);
        setValue("tax_amount", calculated);
      }
    }
  }, [subtotal, taxPresetKey, setValue]);

  // Adjust paid amount when payment status changes
  React.useEffect(() => {
    if (watchedPaymentStatus === "paid") {
      setValue("paid_amount", grandTotal);
    } else if (watchedPaymentStatus === "unpaid") {
      setValue("paid_amount", 0);
    }
  }, [watchedPaymentStatus, grandTotal, setValue]);

  // Load initial options and prefilled data
  React.useEffect(() => {
    setLoadingOptions(true);
    const custParams = new URLSearchParams({ mode: "dropdown", limit: "30" });
    if (prefillCustomerId) custParams.set("include_id", prefillCustomerId);

    const promises: Promise<any>[] = [
      fetch(`/api/customers?${custParams.toString()}`).then((r) => (r.ok ? r.json() : { data: [] })),
      fetch("/api/products?mode=dropdown").then((r) => (r.ok ? r.json() : { data: [] })),
      fetch("/api/ledger-accounts?mode=dropdown&types=cash,bank,debtor").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/settings").then((r) => (r.ok ? r.json() : null)),
    ];

    if (billId) {
      promises.push(fetch(`/api/bills/${billId}`).then((r) => (r.ok ? r.json() : null)));
    } else if (prefillQuotationId) {
      promises.push(fetch(`/api/quotations/${prefillQuotationId}`).then((r) => (r.ok ? r.json() : null)));
    }

    Promise.all(promises)
      .then(([cRes, pRes, laRes, sRes, extraData]) => {
        const custData: Customer[] = cRes.data || [];
        const prodData: Product[] = pRes.data || [];
        seedCustomers(custData);
        setProducts(prodData);

        if (Array.isArray(laRes)) {
          setLedgerAccounts(laRes);
        }

        if (billId && extraData) {
          const bItems =
            extraData.items && extraData.items.length > 0
              ? extraData.items.map((i: any) => ({
                  product_id: i.product_id ?? null,
                  product_name: i.product_name ?? "",
                  hsn_code: i.hsn_code ?? "",
                  quantity: Number(i.quantity) || 1,
                  unit_price: Number(i.unit_price) || 0,
                }))
              : [
                  {
                    product_id: null,
                    product_name: "Item",
                    hsn_code: "",
                    quantity: 1,
                    unit_price: Number(extraData.total_amount || 0),
                  },
                ];

          reset({
            customer_id: extraData.customer_id ?? null,
            customer_name: extraData.customer_name ?? "",
            customer_phone: extraData.customer_phone ?? "",
            customer_email: extraData.customer_email ?? "",
            customer_address: extraData.customer_address ?? "",
            customer_gst_number: extraData.customer_gst_number ?? "",
            tax_type: extraData.tax_type ?? "igst",
            tax_percent: Number(extraData.tax_percent) || 18,
            bill_date: extraData.bill_date ? String(extraData.bill_date).slice(0, 10) : new Date().toISOString().slice(0, 10),
            items: bItems,
            tax_amount: Number(extraData.tax_amount) || 0,
            discount_amount: Number(extraData.discount_amount) || 0,
            paid_amount: Number(extraData.paid_amount) || 0,
            payment_status: extraData.payment_status || "paid",
            payment_method: extraData.payment_method || "cash",
            notes: extraData.notes || "",
            dispatched_from: extraData.dispatched_from || "",
            book_to: extraData.book_to || "",
            transport: extraData.transport || "",
            gr_no: extraData.gr_no || "",
            vehicle_no: extraData.vehicle_no || "",
            dispute_note: extraData.dispute_note || sRes?.dispute_note || "",
            account_id: null,
            record_stock_out: false,
          });
          setTaxPresetKey(deriveTaxPresetKey(extraData.tax_type, extraData.tax_percent));
          if (extraData.customer_id && extraData.customer_name) {
            setSelectedCustomerFallback({
              value: String(extraData.customer_id),
              label: `${extraData.customer_name}${extraData.customer_phone ? ` (${extraData.customer_phone})` : ""}`,
            });
          }
        } else if (extraData) {
          const qData = extraData;
          const qItems =
            qData.items && qData.items.length > 0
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
            record_stock_out: true,
          });
          setTaxPresetKey(deriveTaxPresetKey(qData.tax_type, qData.tax_percent));
          if (qData.customer_id && qData.customer_name) {
            setSelectedCustomerFallback({
              value: String(qData.customer_id),
              label: `${qData.customer_name}${qData.customer_phone ? ` (${qData.customer_phone})` : ""}`,
            });
          }
        } else if (prefillProductId) {
          const foundProd = prodData.find((p) => p.id === Number(prefillProductId));
          if (foundProd) {
            setValue("items.0.product_id", foundProd.id);
            setValue("items.0.product_name", foundProd.name);
            setValue("items.0.hsn_code", foundProd.hsn_code || foundProd.sku || "");
            setValue("items.0.unit_price", Number(foundProd.price || 0));
            setValue("items.0.quantity", prefillQuantity ? Number(prefillQuantity) : 1);
          }
        } else if (prefillCustomerId) {
          const targetCust = custData.find((c) => c.id === Number(prefillCustomerId));
          if (targetCust) {
            setValue("customer_id", targetCust.id);
            setValue("customer_name", targetCust.name);
            setValue("customer_phone", targetCust.phone || "");
            setValue("customer_address", targetCust.address || "");
            setSelectedCustomerFallback({
              value: String(targetCust.id),
              label: `${targetCust.name}${targetCust.phone ? ` (${targetCust.phone})` : ""}`,
            });
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load bill options:", err);
      })
      .finally(() => setLoadingOptions(false));
  }, [billId, prefillQuotationId, prefillCustomerId, prefillProductId, prefillQuantity, reset, setValue, seedCustomers]);

  function handleSelectCustomer(val: string | null) {
    if (!val) {
      setValue("customer_id", null);
      setSelectedCustomerFallback(null);
      return;
    }
    const custId = Number(val);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setValue("customer_id", found.id);
      setValue("customer_name", found.name);
      setValue("customer_phone", found.phone || "");
      setValue("customer_address", found.address || "");
      setSelectedCustomerFallback({
        value: String(found.id),
        label: `${found.name}${found.phone ? ` (${found.phone})` : ""}`,
      });
    }
  }

  function handleSelectProduct(index: number, val: string | null) {
    if (!val) {
      setValue(`items.${index}.product_id`, null);
      setValue(`items.${index}.product_name`, "");
      setValue(`items.${index}.hsn_code`, "");
      setValue(`items.${index}.unit_price`, 0);
      return;
    }
    const prodId = Number(val);
    const found = products.find((p) => p.id === prodId);
    if (found) {
      setValue(`items.${index}.product_id`, found.id);
      setValue(`items.${index}.product_name`, found.name);
      setValue(`items.${index}.hsn_code`, found.hsn_code || found.sku || "");
      setValue(`items.${index}.unit_price`, Number(found.price || 0));
    }
  }

  async function onSubmit(values: FormValues) {
    try {
      const endpoint = billId ? `/api/bills/${billId}` : "/api/bills";
      const method = billId ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          quotation_id: prefillQuotationId ? Number(prefillQuotationId) : null,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || (billId ? "Failed to update bill" : "Failed to create bill"));
      }

      const savedData = await res.json();
      toast.success(billId ? "Bill updated successfully!" : "Bill generated successfully!");

      const targetId = billId || savedData.id || savedData.bill?.id;
      if (targetId) {
        router.push(`/bills/${targetId}`);
      } else {
        router.push("/bills");
      }
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || "Failed to generate bill.");
    }
  }

  if (loadingOptions) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[400px] gap-3">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-sm font-medium text-muted-foreground">Preparing invoice form...</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 pb-16 max-w-5xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" asChild className="gap-1.5 h-9">
            <Link href="/bills">
              <ArrowLeft className="size-4" />
              <span>Back to Bills</span>
            </Link>
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {billId ? "Edit Tax Invoice / Bill" : "Create Tax Invoice / Bill"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {billId ? "Update bill details, dispatch logistics, and items" : "Generate an official GST invoice and record sales"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" asChild className="h-9">
            <Link href={billId ? `/bills/${billId}` : "/bills"}>Cancel</Link>
          </Button>
          <Button type="submit" disabled={isSubmitting} size="sm" className="gap-1.5 h-9 shadow-sm font-medium">
            {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            <span>{billId ? "Save Changes" : "Save & Generate Invoice"}</span>
          </Button>
        </div>
      </div>

      {/* Grid: Customer & Logistics (Symmetric 2-Card Row) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
        {/* Customer Information Card */}
        <Card className="shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <User className="size-4 text-primary" /> Customer Details
            </CardTitle>
            <CardDescription className="text-xs">Select existing customer or enter details manually</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-4 flex-1">
            <div>
              <Label className="text-xs font-medium">Existing Customer (Search &amp; Autofill)</Label>
              <SearchableSelect
                options={customers.map((c) => ({
                  value: String(c.id),
                  label: `${c.name}${c.phone ? ` (${c.phone})` : ""}`,
                }))}
                value={watchedCustomerId ? String(watchedCustomerId) : ""}
                selectedOptionFallback={selectedCustomerFallback}
                loading={searchingCustomers}
                onSearchChange={(q) => handleCustomerSearchChange(q, watchedCustomerId)}
                onValueChange={handleSelectCustomer}
                placeholder="Search and select customer..."
                searchPlaceholder="Search customer by name or phone..."
                className="mt-1"
                triggerClassName="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Customer Name *</Label>
                <Input
                  {...register("customer_name")}
                  placeholder="e.g. Rahul Sharma"
                  className="mt-1 h-9 text-xs"
                />
                {errors.customer_name && (
                  <p className="text-[11px] text-destructive mt-1">{errors.customer_name.message}</p>
                )}
              </div>
              <div>
                <Label className="text-xs font-medium">Phone Number</Label>
                <Input
                  {...register("customer_phone")}
                  placeholder="e.g. 9876543210"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">GSTIN / Tax ID</Label>
                <Input
                  {...register("customer_gst_number")}
                  placeholder="e.g. 27AAAAA0000A1Z5"
                  className="mt-1 h-9 text-xs uppercase"
                />
              </div>
              <div>
                <Label className="text-xs font-medium">Billing Address</Label>
                <Input
                  {...register("customer_address")}
                  placeholder="City, State, Pincode"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Invoice & Dispatch Metadata Card */}
        <Card className="shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Truck className="size-4 text-primary" /> Invoice &amp; Logistics
            </CardTitle>
            <CardDescription className="text-xs">Billing date, destination, transport and dispatch details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-4 flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Invoice Date *</Label>
                <div className="mt-1">
                  <DatePicker
                    value={watch("bill_date")}
                    onChange={(val) => setValue("bill_date", val)}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-medium">Dispatched From: </Label>
                <Input
                  {...register("dispatched_from")}
                  placeholder="e.g. Nagpur Warehouse"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Book To / Destination</Label>
                <Input
                  {...register("book_to")}
                  placeholder="e.g. Delhi, India"
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs font-medium">Transport / Courier</Label>
                <Input
                  {...register("transport")}
                  placeholder="e.g. Safe Express"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-medium">Vehicle No.</Label>
                <Input
                  {...register("vehicle_no")}
                  placeholder="e.g. DL 01 AB 1234"
                  className="mt-1 h-9 text-xs uppercase"
                />
              </div>
              <div>
                <Label className="text-xs font-medium">GR / LR No.</Label>
                <Input
                  {...register("gr_no")}
                  placeholder="e.g. GR-5542"
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-medium">Dispute Note / Jurisdiction</Label>
              <Input
                {...register("dispute_note")}
                placeholder="e.g. Subject to local jurisdiction"
                className="mt-1 h-9 text-xs"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bill Items Table Card */}
      <Card className="shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b bg-muted/20 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FileCheck className="size-4 text-primary" /> Billed Items
            </CardTitle>
            <CardDescription className="text-xs">Add products from inventory catalog or type custom items</CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append({
                product_id: null,
                product_name: "",
                hsn_code: "",
                quantity: 1,
                unit_price: 0,
              })
            }
            className="gap-1 text-xs h-8 shadow-2xs font-medium"
          >
            <Plus className="size-3.5" /> Add Item
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {isDesktop ? (
            /* Desktop Table View */
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 text-muted-foreground border-b font-medium text-[11px] uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[240px]">Product / Description</th>
                    <th className="py-2.5 px-3 w-28">HSN / SKU</th>
                    <th className="py-2.5 px-3 w-20 text-right">Qty</th>
                    <th className="py-2.5 px-3 w-28 text-right">Rate (₹)</th>
                    <th className="py-2.5 px-4 w-32 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {fields.map((field, index) => {
                    const qty = Number(watchedItems[index]?.quantity) || 0;
                    const price = Number(watchedItems[index]?.unit_price) || 0;
                    const lineTotal = qty * price;

                    return (
                      <tr key={field.id} className="hover:bg-muted/15 transition-colors">
                        <td className="py-2.5 px-3 text-center font-mono text-muted-foreground text-xs">
                          {index + 1}
                        </td>
                        <td className="py-2 px-3 min-w-[240px]">
                          <div className="space-y-1">
                            {products.length > 0 && (
                              <SearchableSelect
                                options={products.map((p) => ({
                                  value: String(p.id),
                                  label: p.name,
                                  sublabel: `₹${Number(p.price || 0).toLocaleString("en-IN")}${p.sku ? ` • SKU: ${p.sku}` : ""}`,
                                }))}
                                value={watchedItems[index]?.product_id ? String(watchedItems[index]?.product_id) : ""}
                                onValueChange={(val) => handleSelectProduct(index, val)}
                                placeholder="Search catalog product..."
                                searchPlaceholder="Search catalog by name or SKU..."
                                triggerClassName="h-8 text-xs bg-background"
                              />
                            )}
                            <Input
                              {...register(`items.${index}.product_name`)}
                              placeholder="Product name or custom description..."
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <Input
                            {...register(`items.${index}.hsn_code`)}
                            placeholder="HSN / SKU"
                            className="h-8 text-xs font-mono"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <Input
                            type="number"
                            min={1}
                            {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                            className="h-8 text-xs text-right font-mono"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <Input
                            type="number"
                            step="0.01"
                            min={0}
                            {...register(`items.${index}.unit_price`, { valueAsNumber: true })}
                            className="h-8 text-xs text-right font-mono"
                          />
                        </td>
                        <td className="py-2 px-4 text-right font-mono font-semibold text-foreground text-sm">
                          ₹{lineTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {fields.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => remove(index)}
                              className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Mobile Item Card List (Responsive UI) */
            <div className="divide-y divide-border/60">
              {fields.map((field, index) => {
                const qty = Number(watchedItems[index]?.quantity) || 0;
                const price = Number(watchedItems[index]?.unit_price) || 0;
                const lineTotal = qty * price;

                return (
                  <div key={field.id} className="p-3.5 space-y-3 bg-card hover:bg-muted/10 transition-colors">
                    {/* Top Row: Item Number & Line Total & Delete button */}
                    <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                      <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                        Item #{index + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">Amount:</span>
                        <span className="font-mono font-bold text-sm text-foreground">
                          ₹{lineTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </span>
                        {fields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => remove(index)}
                            className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors ml-1"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Product Search & Custom Description */}
                    <div className="space-y-1.5">
                      <Label className="text-[11px] font-semibold text-muted-foreground">Product Description *</Label>
                      {products.length > 0 && (
                        <SearchableSelect
                          options={products.map((p) => ({
                            value: String(p.id),
                            label: p.name,
                            sublabel: `₹${Number(p.price || 0).toLocaleString("en-IN")}${p.sku ? ` • SKU: ${p.sku}` : ""}`,
                          }))}
                          value={watchedItems[index]?.product_id ? String(watchedItems[index]?.product_id) : ""}
                          onValueChange={(val) => handleSelectProduct(index, val)}
                          placeholder="Select from product catalog..."
                          searchPlaceholder="Search catalog by name or SKU..."
                          triggerClassName="h-8 text-xs bg-background"
                        />
                      )}
                      <Input
                        {...register(`items.${index}.product_name`)}
                        placeholder="Product name or custom description..."
                        className="h-8 text-xs bg-background"
                      />
                    </div>

                    {/* HSN, Quantity & Rate Grid */}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <Label className="text-[10px] font-medium text-muted-foreground">HSN/SKU</Label>
                        <Input
                          {...register(`items.${index}.hsn_code`)}
                          placeholder="HSN"
                          className="h-8 text-xs font-mono mt-0.5"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] font-medium text-muted-foreground">Qty *</Label>
                        <Input
                          type="number"
                          min={1}
                          {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                          className="h-8 text-xs text-right font-mono mt-0.5"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] font-medium text-muted-foreground">Rate (₹) *</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          {...register(`items.${index}.unit_price`, { valueAsNumber: true })}
                          className="h-8 text-xs text-right font-mono mt-0.5"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="p-3 border-t bg-muted/15 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                append({
                  product_id: null,
                  product_name: "",
                  hsn_code: "",
                  quantity: 1,
                  unit_price: 0,
                })
              }
              className="gap-1.5 text-xs h-8 shadow-2xs font-medium"
            >
              <Plus className="size-3.5" /> Add Another Row
            </Button>
            <div className="flex items-center gap-4 text-xs">
              <span className="text-muted-foreground">
                Total Items: <span className="font-semibold text-foreground">{fields.length}</span>
              </span>
              <span className="text-muted-foreground border-l pl-4 font-medium">
                Items Subtotal: <span className="font-mono font-bold text-foreground">₹{subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bottom Grid: Payment, Taxes & Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left 2 Cols: Taxes, Payment & Notes */}
        <div className="lg:col-span-2 space-y-5">
          {/* Payment & Settlement Card */}
          <Card className="shadow-xs">
            <CardHeader className="pb-3 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <CreditCard className="size-4 text-primary" /> Payment &amp; Settlement
              </CardTitle>
              <CardDescription className="text-xs">Record payment status, method and ledger account</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-medium">Payment Status</Label>
                  <Select
                    value={watchedPaymentStatus}
                    onValueChange={(val: any) => setValue("payment_status", val)}
                  >
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid">Paid in Full</SelectItem>
                      <SelectItem value="partial">Partial Payment</SelectItem>
                      <SelectItem value="unpaid">Unpaid / Due</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Payment Method</Label>
                  <Select
                    value={watch("payment_method")}
                    onValueChange={(val: any) => setValue("payment_method", val)}
                  >
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="bank">Bank Transfer / UPI</SelectItem>
                      <SelectItem value="credit">Credit / Cheque</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Amount Paid (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    {...register("paid_amount", { valueAsNumber: true })}
                    className="mt-1 h-9 text-xs font-mono"
                  />
                </div>
              </div>

              {ledgerAccounts.length > 0 && (
                <div>
                  <Label className="text-xs font-medium">Deposit into Ledger Account</Label>
                  <Select
                    value={watch("account_id") ? String(watch("account_id")) : "none"}
                    onValueChange={(val) => setValue("account_id", val === "none" ? null : Number(val))}
                  >
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue placeholder="Select Account (Optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Auto / Default</SelectItem>
                      {ledgerAccounts.map((acc) => (
                        <SelectItem key={acc.id} value={String(acc.id)}>
                          {acc.name} ({acc.type || "account"})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="flex items-center space-x-2 pt-1">
                <Checkbox
                  id="record_stock_out"
                  checked={watch("record_stock_out")}
                  onCheckedChange={(c) => setValue("record_stock_out", !!c)}
                />
                <Label htmlFor="record_stock_out" className="text-xs font-normal cursor-pointer text-muted-foreground">
                  Automatically deduct billed quantities from Product Inventory Stock
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* Tax & Discount Card */}
          <Card className="shadow-xs">
            <CardHeader className="pb-3 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Calculator className="size-4 text-primary" /> Tax &amp; Discounts
              </CardTitle>
              <CardDescription className="text-xs">Configure GST rates, auto-calculated tax, and discounts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-medium">GST / Tax Preset</Label>
                  <Select value={taxPresetKey} onValueChange={handleSelectTaxPreset}>
                    <SelectTrigger className="mt-1 h-9 text-xs">
                      <SelectValue placeholder="Select Tax Rate" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="igst_18">18% IGST (Inter-State)</SelectItem>
                      <SelectItem value="cgst_sgst_18">18% CGST + SGST (9% + 9%)</SelectItem>
                      <SelectItem value="igst_12">12% IGST</SelectItem>
                      <SelectItem value="cgst_sgst_12">12% CGST + SGST (6% + 6%)</SelectItem>
                      <SelectItem value="igst_5">5% IGST</SelectItem>
                      <SelectItem value="cgst_sgst_5">5% CGST + SGST (2.5% + 2.5%)</SelectItem>
                      <SelectItem value="igst_28">28% IGST</SelectItem>
                      <SelectItem value="none">No Tax (0%)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-medium">Tax Amount (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    {...register("tax_amount", { valueAsNumber: true })}
                    placeholder="0.00"
                    className="mt-1 h-9 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs font-medium">Special Discount (₹)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    {...register("discount_amount", { valueAsNumber: true })}
                    placeholder="0.00"
                    className="mt-1 h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Notes & Remarks Card */}
          <Card className="shadow-xs">
            <CardHeader className="pb-3 border-b bg-muted/20">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileText className="size-4 text-primary" /> Terms &amp; Invoice Remarks
              </CardTitle>
              <CardDescription className="text-xs">Custom remarks, payment terms or warranty notes</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <Textarea
                {...register("notes")}
                placeholder="Enter custom remarks, warranty notes or payment terms..."
                rows={3}
                className="text-xs resize-none"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right Col: Grand Total Summary Card */}
        <div className="lg:col-span-1">
          <Card className="shadow-md border-primary/25 bg-card sticky top-20 overflow-hidden">
            <CardHeader className="pb-3 border-b bg-primary/5">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                <Receipt className="size-4 text-primary" /> Invoice Summary
              </CardTitle>
              <CardDescription className="text-xs">Final payable breakdown</CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-3.5">
              <div className="flex justify-between items-center text-xs text-muted-foreground">
                <span>Subtotal ({watchedItems.length} items)</span>
                <span className="font-mono font-medium text-foreground">
                  ₹{subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-xs text-muted-foreground">
                <span>Tax Amount</span>
                <span className="font-mono font-medium text-foreground">
                  ₹{Number(watchedTaxAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>

              {Number(watchedDiscount) > 0 && (
                <div className="flex justify-between items-center text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span>Special Discount</span>
                  <span className="font-mono font-semibold">
                    - ₹{Number(watchedDiscount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              <div className="border-t pt-3.5 flex justify-between items-baseline">
                <span className="text-sm font-bold text-foreground">Grand Total</span>
                <span className="text-xl sm:text-2xl font-black font-mono tracking-tight text-primary">
                  ₹{grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-xs pt-2 border-t text-muted-foreground">
                <span>Amount Paid:</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  ₹{Number(watchedPaidAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              </div>

              {remainingDue > 0 && (
                <div className="flex justify-between items-center text-xs text-rose-600 dark:text-rose-400 font-semibold">
                  <span>Balance Due:</span>
                  <span className="font-mono font-bold">
                    ₹{remainingDue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-10 gap-2 font-semibold shadow-sm"
                >
                  {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  <span>Save &amp; Generate Invoice</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
