import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Check, ChevronDown, ChevronUp, ChevronsUpDown, Pencil, Trash2, X } from "lucide-react";
import { countries, directoryTypes, siteImagePath, type Country } from "@/lib/directory-admin";
import {
  adminDeleteListingFn,
  adminListListingsFn,
  adminSaveListingFn,
  adminSetListingStatusFn,
} from "@/api/listings";
import { adminListCategoriesFn } from "@/api/categories";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { pageHead } from "@/lib/site";

export const Route = createFileRoute("/admin/listings")({
  head: () =>
    pageHead({
      title: "Listings | Admin",
      description: "Manage directory listings.",
      path: "/admin/listings",
    }),
  loader: async () => {
    const listings = await adminListListingsFn({ data: {} });
    const categories = await adminListCategoriesFn({ data: {} });
    return { listings, categories };
  },
  component: AdminListingsPage,
});

type ListingStatus = "published" | "pending" | "rejected";
type SortKey = "name" | "country" | "category" | "city" | "status";
type SortValue = `${SortKey}-${"asc" | "desc"}`;

type FormState = {
  id?: string;
  name: string;
  category: string;
  directoryType: (typeof directoryTypes)[number];
  country: Country;
  city: string;
  image: string;
  phone: string;
  address: string;
  description: string;
  serviceDetails: string;
  featured: boolean;
  status: ListingStatus;
};

const pageSizeOptions = [10, 20, 50] as const;
const fieldClass = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm";
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 10 * 1024 * 1024;

const emptyForm = (): FormState => ({
  name: "",
  category: "",
  directoryType: "Business",
  country: "UK",
  city: "",
  image: "",
  phone: "",
  address: "",
  description: "",
  serviceDetails: "",
  featured: false,
  status: "published",
});

function SortButton({
  label,
  sortKey,
  active,
  descending,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: boolean;
  descending: boolean;
  onSort: (key: SortKey) => void;
}) {
  const Icon = active ? (descending ? ChevronDown : ChevronUp) : ChevronsUpDown;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-medium"
      onClick={() => onSort(sortKey)}
    >
      {label}
      <Icon className={`size-3.5 ${active ? "" : "opacity-40"}`} />
    </button>
  );
}

function pageWindow(current: number, count: number) {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index);
  const pages = new Set([0, count - 1, current - 1, current, current + 1]);
  return [...pages].filter((page) => page >= 0 && page < count).sort((left, right) => left - right);
}

function statusLabel(status: ListingStatus) {
  if (status === "published") return "Published";
  if (status === "pending") return "Pending";
  return "Rejected";
}

function AdminListingsPage() {
  const { listings: initial, categories } = Route.useLoaderData();
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState<"all" | Country>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ListingStatus>("all");
  const [sort, setSort] = useState<SortValue>("name-asc");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<(typeof pageSizeOptions)[number]>(10);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [message, setMessage] = useState("");
  const [uploadedImage, setUploadedImage] = useState("");
  const [imageError, setImageError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<(typeof initial)[number] | null>(null);

  const categoryNames = useMemo(
    () =>
      [...new Set(categories.map((category) => category.name))].sort((left, right) =>
        left.localeCompare(right),
      ),
    [categories],
  );

  const visible = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const direction = sort.endsWith("desc") ? -1 : 1;
    const sortKey = sort.slice(0, sort.lastIndexOf("-")) as SortKey;
    return items
      .filter((item) => statusFilter === "all" || item.status === statusFilter)
      .filter((item) => countryFilter === "all" || item.country === countryFilter)
      .filter((item) => categoryFilter === "all" || item.category === categoryFilter)
      .filter((item) => {
        if (!normalizedQuery) return true;
        return [item.name, item.category, item.city, item.phone, item.address].some((value) =>
          value.toLocaleLowerCase().includes(normalizedQuery),
        );
      })
      .sort((left, right) => {
        const compared =
          sortKey === "country"
            ? left.country.localeCompare(right.country)
            : sortKey === "category"
              ? left.category.localeCompare(right.category)
              : sortKey === "city"
                ? left.city.localeCompare(right.city)
                : sortKey === "status"
                  ? left.status.localeCompare(right.status)
                  : left.name.localeCompare(right.name);
        return compared * direction || left.name.localeCompare(right.name);
      });
  }, [categoryFilter, countryFilter, items, query, sort, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageStart = visible.length === 0 ? 0 : currentPage * pageSize;
  const pageItems = visible.slice(pageStart, pageStart + pageSize);
  const countryCategories = categories.filter((category) => category.country === form.country);
  const previewImage = uploadedImage || form.image;

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [currentPage, page]);

  function resetPage() {
    setPage(0);
  }

  function toggleSort(key: SortKey) {
    setSort((current) => (current === `${key}-asc` ? `${key}-desc` : `${key}-asc`));
    resetPage();
  }

  async function refresh() {
    setItems(await adminListListingsFn({ data: {} }));
  }

  function openCreate() {
    setForm(emptyForm());
    setUploadedImage("");
    setImageError("");
    setOpen(true);
  }

  function openEdit(item: (typeof items)[number]) {
    setUploadedImage("");
    setImageError("");
    setForm({
      id: item.id,
      name: item.name,
      category: item.category,
      directoryType: item.directoryType,
      country: item.country,
      city: item.city,
      image: item.image,
      phone: item.phone,
      address: item.address,
      description: item.description,
      serviceDetails: item.serviceDetails.join("\n"),
      featured: item.featured,
      status: item.status,
    });
    setOpen(true);
  }

  function onImageSelect(file?: File) {
    setImageError("");
    if (!file) return;
    if (file.size > maxImageBytes) {
      setUploadedImage("");
      setImageError("Image must be 10 MB or smaller.");
      return;
    }
    if (!allowedImageTypes.has(file.type)) {
      setUploadedImage("");
      setImageError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setUploadedImage(reader.result);
      else setImageError("Could not read this image. Please try another file.");
    };
    reader.onerror = () => setImageError("Could not read this image. Please try another file.");
    reader.readAsDataURL(file);
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setImageError("");
    try {
      await adminSaveListingFn({
        data: {
          id: form.id,
          name: form.name,
          category: form.category,
          directoryType: form.directoryType,
          country: form.country,
          city: form.city,
          image: uploadedImage || form.image || siteImagePath(form.country),
          phone: form.phone,
          address: form.address,
          description: form.description,
          serviceDetails: form.serviceDetails
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
          featured: form.featured,
          status: form.status,
        },
      });
      setOpen(false);
      setUploadedImage("");
      setMessage("Listing saved.");
      await refresh();
    } catch {
      setImageError(
        "Could not save the listing image. Use a JPEG, PNG, or WebP image up to 10 MB.",
      );
    }
  }

  async function setStatus(id: string, status: ListingStatus) {
    await adminSetListingStatusFn({ data: { id, status } });
    setMessage(status === "published" ? "Listing approved." : "Listing rejected.");
    await refresh();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Listings</h1>
          <p className="mt-2 text-muted-foreground">
            Create, approve, and edit directory listings.
          </p>
        </div>
        <button
          type="button"
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white"
          onClick={openCreate}
        >
          Add listing
        </button>
      </div>
      {message ? <p className="text-sm text-primary">{message}</p> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
        <div className="grid gap-3 border-b border-border p-4 lg:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(9rem,0.7fr))]">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Search listings
            <input
              className={fieldClass}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                resetPage();
              }}
              placeholder="Search name, city, phone, or address"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Country
            <select
              className={fieldClass}
              value={countryFilter}
              onChange={(event) => {
                setCountryFilter(event.target.value as "all" | Country);
                resetPage();
              }}
            >
              <option value="all">All countries</option>
              {countries.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Category
            <select
              className={fieldClass}
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                resetPage();
              }}
            >
              <option value="all">All categories</option>
              {categoryNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Status
            <select
              className={fieldClass}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | ListingStatus);
                resetPage();
              }}
            >
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Sort
            <select
              className={fieldClass}
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as SortValue);
                resetPage();
              }}
            >
              <option value="name-asc">Name: A to Z</option>
              <option value="name-desc">Name: Z to A</option>
              <option value="country-asc">Country: A to Z</option>
              <option value="country-desc">Country: Z to A</option>
              <option value="category-asc">Category: A to Z</option>
              <option value="category-desc">Category: Z to A</option>
              <option value="city-asc">City: A to Z</option>
              <option value="city-desc">City: Z to A</option>
              <option value="status-asc">Status: A to Z</option>
              <option value="status-desc">Status: Z to A</option>
            </select>
          </label>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-secondary/70 hover:bg-secondary/70">
              <TableHead className="w-[32%] pl-4">
                <SortButton
                  label="Name"
                  sortKey="name"
                  active={sort.startsWith("name")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead>
                <SortButton
                  label="Country"
                  sortKey="country"
                  active={sort.startsWith("country")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead>
                <SortButton
                  label="Category"
                  sortKey="category"
                  active={sort.startsWith("category")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead>
                <SortButton
                  label="City"
                  sortKey="city"
                  active={sort.startsWith("city")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead>
                <SortButton
                  label="Status"
                  sortKey="status"
                  active={sort.startsWith("status")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead className="pr-4 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageItems.length === 0 ? (
              <TableRow>
                <TableCell className="px-4 py-10 text-center text-muted-foreground" colSpan={6}>
                  No listings match these filters.
                </TableCell>
              </TableRow>
            ) : (
              pageItems.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="pl-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={item.image}
                        alt=""
                        className="size-10 rounded-md border border-border object-cover"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{item.name}</span>
                        {item.featured ? (
                          <span className="text-xs text-muted-foreground">Featured</span>
                        ) : null}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{item.country}</Badge>
                  </TableCell>
                  <TableCell>{item.category}</TableCell>
                  <TableCell>{item.city || "—"}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        item.status === "published"
                          ? "default"
                          : item.status === "pending"
                            ? "secondary"
                            : "outline"
                      }
                    >
                      {statusLabel(item.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="pr-4">
                    <div className="flex justify-end gap-1">
                      {item.status !== "published" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Approve ${item.name}`}
                          onClick={() => setStatus(item.id, "published")}
                        >
                          <Check />
                        </Button>
                      ) : null}
                      {item.status !== "rejected" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Reject ${item.name}`}
                          onClick={() => setStatus(item.id, "rejected")}
                        >
                          <X />
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${item.name}`}
                        onClick={() => openEdit(item)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-brand"
                        aria-label={`Delete ${item.name}`}
                        onClick={() => setPendingDelete(item)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {visible.length === 0
              ? "0 listings"
              : `Showing ${pageStart + 1}–${pageStart + pageItems.length} of ${visible.length}`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Rows
              <select
                className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value) as (typeof pageSizeOptions)[number]);
                  resetPage();
                }}
              >
                {pageSizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              Previous
            </Button>
            {pageWindow(currentPage, pageCount).map((pageNumber, index, pages) => {
              const previous = pages[index - 1];
              return (
                <span key={pageNumber} className="flex items-center gap-2">
                  {previous !== undefined && pageNumber - previous > 1 ? (
                    <span className="px-1 text-muted-foreground">…</span>
                  ) : null}
                  <Button
                    type="button"
                    variant={pageNumber === currentPage ? "default" : "outline"}
                    size="sm"
                    className="min-w-8"
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber + 1}
                  </Button>
                </span>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage >= pageCount - 1}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit listing" : "Add listing"}</DialogTitle>
            <DialogDescription>
              Published listings appear in the public directory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm sm:col-span-2">
              Business name
              <input
                className={fieldClass}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Country
              <select
                className={fieldClass}
                value={form.country}
                onChange={(event) => {
                  const country = event.target.value as Country;
                  const nextCategories = categories.filter(
                    (category) => category.country === country,
                  );
                  const category = nextCategories.some((item) => item.name === form.category)
                    ? form.category
                    : (nextCategories[0]?.name ?? "");
                  setForm({ ...form, country, category });
                }}
              >
                {countries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Category
              <select
                className={fieldClass}
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                required
              >
                <option value="" disabled>
                  Select a category
                </option>
                {!countryCategories.some((category) => category.name === form.category) &&
                form.category ? (
                  <option value={form.category}>{form.category} (current listing category)</option>
                ) : null}
                {countryCategories.map((category) => (
                  <option key={category.id} value={category.name}>
                    {category.name}
                    {category.status === "hidden" ? " (hidden)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Directory type
              <select
                className={fieldClass}
                value={form.directoryType}
                onChange={(event) =>
                  setForm({
                    ...form,
                    directoryType: event.target.value as FormState["directoryType"],
                  })
                }
              >
                {directoryTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              City
              <input
                className={fieldClass}
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Phone
              <input
                className={fieldClass}
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Status
              <select
                className={fieldClass}
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as ListingStatus })
                }
              >
                <option value="published">Published</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Address
              <input
                className={fieldClass}
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Image
              <input
                className={fieldClass}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => onImageSelect(event.currentTarget.files?.[0])}
              />
              <span className="text-xs text-muted-foreground">
                JPEG, PNG, or WebP. Maximum file size: 10 MB.
              </span>
              {imageError ? <span className="text-sm text-brand">{imageError}</span> : null}
            </label>
            {previewImage ? (
              <img
                src={previewImage}
                alt=""
                className="max-h-40 w-fit max-w-full rounded-md border border-border object-contain sm:col-span-2"
              />
            ) : null}
            <label className="grid gap-1 text-sm sm:col-span-2">
              Description
              <textarea
                className="rounded-md border border-border px-3 py-2 text-sm"
                rows={3}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Services
              <textarea
                className="rounded-md border border-border px-3 py-2 text-sm"
                rows={3}
                value={form.serviceDetails}
                onChange={(event) => setForm({ ...form, serviceDetails: event.target.value })}
                placeholder="One service per line"
              />
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(event) => setForm({ ...form, featured: event.target.checked })}
              />
              Featured
            </label>
            <DialogFooter className="sm:col-span-2">
              <button
                type="button"
                className="rounded-md border border-border px-4 py-2 text-sm"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white"
              >
                {form.id ? "Update listing" : "Create listing"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(next) => {
          if (!next) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the listing from the directory.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async (event) => {
                event.preventDefault();
                const target = pendingDelete;
                if (!target) return;
                await adminDeleteListingFn({ data: { id: target.id } });
                setPendingDelete(null);
                setMessage("Listing deleted.");
                await refresh();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
