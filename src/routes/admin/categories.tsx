import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown, Pencil, Trash2 } from "lucide-react";
import { categoryGroupOptions, countries, type Country } from "@/lib/directory-admin";
import {
  adminDeleteCategoryFn,
  adminListCategoriesFn,
  adminSaveCategoryFn,
} from "@/api/categories";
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

export const Route = createFileRoute("/admin/categories")({
  head: () =>
    pageHead({
      title: "Categories | Admin",
      description: "Manage directory categories.",
      path: "/admin/categories",
    }),
  loader: () => adminListCategoriesFn({ data: {} }),
  component: AdminCategoriesPage,
});

type CategoryStatus = "visible" | "hidden";

type FormState = {
  id?: string;
  name: string;
  country: Country;
  image: string;
  serviceOrder: number;
  groupIds: string[];
  sourceUrl: string;
  status: CategoryStatus;
};

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 10 * 1024 * 1024;
const pageSizeOptions = [10, 20, 50] as const;
const fieldClass = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm";

type SortValue =
  | "name-asc"
  | "name-desc"
  | "country-asc"
  | "country-desc"
  | "order-asc"
  | "order-desc"
  | "status-asc"
  | "status-desc";

function groupLabel(id: string) {
  return categoryGroupOptions.find((group) => group.id === id)?.label ?? id;
}

function SortButton({
  label,
  sortKey,
  active,
  descending,
  onSort,
}: {
  label: string;
  sortKey: "name" | "country" | "order" | "status";
  active: boolean;
  descending: boolean;
  onSort: (key: "name" | "country" | "order" | "status") => void;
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

const emptyForm = (serviceOrder = 1): FormState => ({
  name: "",
  country: "UK",
  image: "",
  serviceOrder,
  groupIds: [],
  sourceUrl: "",
  status: "visible",
});

function nextOrder(items: Array<{ country: Country; serviceOrder: number }>, country: Country) {
  return (
    items
      .filter((item) => item.country === country)
      .reduce((max, item) => Math.max(max, item.serviceOrder), 0) + 1
  );
}

function AdminCategoriesPage() {
  const initial = Route.useLoaderData();
  const [items, setItems] = useState(initial);
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState<"all" | Country>("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | CategoryStatus>("all");
  const [sort, setSort] = useState<SortValue>("name-asc");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<(typeof pageSizeOptions)[number]>(10);
  const [pendingDelete, setPendingDelete] = useState<(typeof initial)[number] | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(nextOrder(initial, "UK")));
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [imageError, setImageError] = useState("");
  const [isReadingImage, setIsReadingImage] = useState(false);

  const listed = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const direction = sort.endsWith("desc") ? -1 : 1;
    const sortKey = sort.slice(0, sort.lastIndexOf("-"));
    return items
      .filter((item) => {
        if (countryFilter !== "all" && item.country !== countryFilter) return false;
        if (groupFilter !== "all" && !item.groupIds.includes(groupFilter)) return false;
        if (statusFilter !== "all" && (item.status ?? "visible") !== statusFilter) return false;
        if (!normalizedQuery) return true;
        const groups = item.groupIds.map(groupLabel).join(" ");
        return [item.name, item.country, item.status ?? "visible", groups].some((value) =>
          value.toLocaleLowerCase().includes(normalizedQuery),
        );
      })
      .sort((left, right) => {
        const compared =
          sortKey === "country"
            ? left.country.localeCompare(right.country)
            : sortKey === "order"
              ? left.serviceOrder - right.serviceOrder
              : sortKey === "status"
                ? (left.status ?? "visible").localeCompare(right.status ?? "visible")
                : left.name.localeCompare(right.name);
        return compared * direction || left.name.localeCompare(right.name);
      });
  }, [countryFilter, groupFilter, items, query, sort, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(listed.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageStart = listed.length === 0 ? 0 : currentPage * pageSize;
  const pageItems = listed.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    if (page !== currentPage) setPage(currentPage);
  }, [currentPage, page]);

  function resetPage() {
    setPage(0);
  }

  function toggleSort(key: "name" | "country" | "order" | "status") {
    setSort((current) => {
      if (current === `${key}-asc`) return `${key}-desc`;
      return `${key}-asc`;
    });
    resetPage();
  }

  async function refresh() {
    const updated = await adminListCategoriesFn({ data: {} });
    setItems(updated);
    return updated;
  }

  function openCreate() {
    setForm(emptyForm(nextOrder(items, "UK")));
    setFormError("");
    setImageError("");
    setOpen(true);
  }

  function openEdit(item: (typeof items)[number]) {
    setForm({
      id: item.id,
      name: item.name,
      country: item.country,
      image: item.image,
      serviceOrder: item.serviceOrder,
      groupIds: item.groupIds,
      sourceUrl: item.sourceUrl,
      status: item.status ?? "visible",
    });
    setFormError("");
    setImageError("");
    setOpen(true);
  }

  function onImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setImageError("");
    if (!file) return;

    if (file.size > maxImageBytes) {
      setIsReadingImage(false);
      setImageError("Choose an image that is 10 MB or smaller.");
      event.currentTarget.value = "";
      return;
    }
    if (!allowedImageTypes.has(file.type)) {
      setIsReadingImage(false);
      setImageError("Choose a JPEG, PNG, or WebP image.");
      event.currentTarget.value = "";
      return;
    }

    const reader = new FileReader();
    setIsReadingImage(true);
    reader.onload = () => {
      if (typeof reader.result === "string")
        setForm((current) => ({ ...current, image: reader.result as string }));
      else setImageError("Could not read this image. Please choose another file.");
      setIsReadingImage(false);
    };
    reader.onerror = () => {
      setImageError("Could not read this image. Please choose another file.");
      setIsReadingImage(false);
    };
    reader.readAsDataURL(file);
  }

  async function onSave(event: FormEvent) {
    event.preventDefault();
    setFormError("");
    if (!form.image) {
      setFormError("Upload a category image.");
      return;
    }
    if (isReadingImage) {
      setFormError("Wait for the image to finish loading.");
      return;
    }
    if (imageError) {
      setFormError(imageError);
      return;
    }
    try {
      await adminSaveCategoryFn({
        data: {
          id: form.id,
          name: form.name,
          country: form.country,
          image: form.image,
          serviceOrder: form.serviceOrder,
          groupIds: form.groupIds,
          sourceUrl: form.sourceUrl,
          status: form.status,
        },
      });
      await refresh();
      setOpen(false);
      setMessage("Category saved.");
    } catch (error) {
      setFormError(
        error instanceof Error && error.message ? error.message : "Could not save this category.",
      );
    }
  }

  function toggleGroup(id: string) {
    setForm((current) => ({
      ...current,
      groupIds: current.groupIds.includes(id)
        ? current.groupIds.filter((item) => item !== id)
        : [...current.groupIds, id],
    }));
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Categories</h1>
          <p className="mt-2 text-muted-foreground">
            Manage directory categories and set their order in the Services For You section.
          </p>
        </div>
        <button
          type="button"
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white"
          onClick={openCreate}
        >
          Add category
        </button>
      </div>
      {message ? <p className="text-sm text-primary">{message}</p> : null}

      <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
        <div className="grid gap-3 border-b border-border p-4 lg:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(9rem,0.7fr))]">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Search categories
            <input
              className={fieldClass}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                resetPage();
              }}
              placeholder="Search by name"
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
            Group
            <select
              className={fieldClass}
              value={groupFilter}
              onChange={(event) => {
                setGroupFilter(event.target.value);
                resetPage();
              }}
            >
              <option value="all">All groups</option>
              {categoryGroupOptions.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.label}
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
                setStatusFilter(event.target.value as "all" | CategoryStatus);
                resetPage();
              }}
            >
              <option value="all">All statuses</option>
              <option value="visible">Visible</option>
              <option value="hidden">Hidden</option>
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
              <option value="order-asc">Order: low to high</option>
              <option value="order-desc">Order: high to low</option>
              <option value="status-asc">Status: A to Z</option>
              <option value="status-desc">Status: Z to A</option>
            </select>
          </label>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-secondary/70 hover:bg-secondary/70">
              <TableHead className="w-[42%] pl-4">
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
                  label="Order"
                  sortKey="order"
                  active={sort.startsWith("order")}
                  descending={sort.endsWith("desc")}
                  onSort={toggleSort}
                />
              </TableHead>
              <TableHead>Groups</TableHead>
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
                  No categories match these filters.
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
                      <span className="font-medium">{item.name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{item.country}</Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{item.serviceOrder}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {item.groupIds.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        item.groupIds.map((id) => (
                          <Badge key={id} variant="outline">
                            {groupLabel(id)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={(item.status ?? "visible") === "visible" ? "default" : "outline"}
                    >
                      {(item.status ?? "visible") === "visible" ? "Visible" : "Hidden"}
                    </Badge>
                  </TableCell>
                  <TableCell className="pr-4">
                    <div className="flex justify-end gap-1">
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
            {listed.length === 0
              ? "0 categories"
              : `Showing ${pageStart + 1}–${pageStart + pageItems.length} of ${listed.length}`}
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
              This removes the category from the directory. Listings that already use it stay in
              place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingDelete) return;
                await adminDeleteCategoryFn({ data: { id: pendingDelete.id } });
                setPendingDelete(null);
                await refresh();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit category" : "Add category"}</DialogTitle>
            <DialogDescription>
              Hidden categories stay out of the public directory.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Category name
              <input
                className="rounded-md border border-border px-3 py-2 text-sm"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Country
              <select
                className="rounded-md border border-border px-3 py-2 text-sm"
                value={form.country}
                onChange={(e) => {
                  const country = e.target.value as Country;
                  setForm({
                    ...form,
                    country,
                    serviceOrder: form.id ? form.serviceOrder : nextOrder(items, country),
                  });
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
              Services For You order
              <input
                className="rounded-md border border-border px-3 py-2 text-sm"
                type="number"
                min={1}
                step={1}
                value={form.serviceOrder}
                onChange={(e) => setForm({ ...form, serviceOrder: Number(e.target.value) })}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              Status
              <select
                className="rounded-md border border-border px-3 py-2 text-sm"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as CategoryStatus })}
              >
                <option value="visible">Visible</option>
                <option value="hidden">Hidden</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Image
              <input
                className="rounded-md border border-border px-3 py-2 text-sm"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onImageChange}
              />
              <span className="text-xs text-muted-foreground">
                JPEG, PNG, or WebP. Maximum file size: 10 MB.
                {isReadingImage ? " Reading image…" : ""}
              </span>
              {imageError ? <span className="text-sm text-brand">{imageError}</span> : null}
            </label>
            {form.image ? (
              <img
                src={form.image}
                alt=""
                className="max-h-40 w-fit max-w-full rounded-md border border-border object-contain sm:col-span-2"
              />
            ) : null}
            <label className="grid gap-1 text-sm sm:col-span-2">
              Source URL
              <input
                className="rounded-md border border-border px-3 py-2 text-sm"
                value={form.sourceUrl}
                onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
              />
            </label>
            <fieldset className="grid gap-2 sm:col-span-2">
              <legend className="text-sm">Groups</legend>
              <div className="flex flex-wrap gap-3">
                {categoryGroupOptions.map((group) => (
                  <label key={group.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={form.groupIds.includes(group.id)}
                      onChange={() => toggleGroup(group.id)}
                    />
                    {group.label}
                  </label>
                ))}
              </div>
            </fieldset>
            {formError ? <p className="text-sm text-brand sm:col-span-2">{formError}</p> : null}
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
                {form.id ? "Update category" : "Create category"}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
