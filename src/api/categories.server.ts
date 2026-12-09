import { ObjectId } from "mongodb";
import {
  categoriesFor,
  categoryGroups,
  getCategory,
  slugify,
  type Country,
  type Service,
} from "@/lib/directory-content";
import { requireAdmin } from "./auth.server";
import { categoriesCollection } from "./db.server";
import { storeListingImage } from "./listing-images.server";
import { seedDatabase } from "./seed.server";
import type { CategoryDoc, CategoryStatus } from "./types.server";

type CategoryRecord = Service & {
  id: string;
  groupIds: string[];
  serviceOrder: number;
  status: CategoryStatus;
};

function toService(doc: CategoryDoc): CategoryRecord {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    country: doc.country,
    image: doc.image,
    serviceOrder: doc.serviceOrder ?? 1,
    sourceUrl: doc.sourceUrl,
    groupIds: doc.groupIds,
    status: doc.status ?? "visible",
  } as CategoryRecord;
}

async function storeCategoryImage(image: string) {
  try {
    return await storeListingImage(image);
  } catch (error) {
    if (error instanceof Error && error.message === "IMAGE_TOO_LARGE") {
      throw new Error("Choose an image that is 10 MB or smaller.");
    }
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
}

async function ensureSeeded() {
  await seedDatabase();
}

export async function getCategories(country?: Country) {
  try {
    await ensureSeeded();
    const col = await categoriesCollection();
    const query = country ? { country, status: { $ne: "hidden" } } : { status: { $ne: "hidden" } };
    const docs = await col.find(query).sort({ name: 1 }).toArray();
    return docs.map(toService);
  } catch (error) {
    console.error("Unable to load directory categories; using bundled source records:", error);
    return (
      country ? categoriesFor(country) : categoriesFor("India").concat(categoriesFor("UK"))
    ).map((item, index) => ({
      ...item,
      serviceOrder: index + 1,
      status: "visible" as const,
      groupIds: categoryGroups
        .filter((group) => group.categories?.includes(item.name as never))
        .map((group) => group.id)
        .filter((id) => id !== "all"),
    }));
  }
}

export async function getCategoryBySlug(country: Country, slug: string) {
  try {
    await ensureSeeded();
    const col = await categoriesCollection();
    const doc = await col.findOne({ country, slug, status: { $ne: "hidden" } });
    return doc ? toService(doc) : null;
  } catch (error) {
    console.error("Unable to load directory category; using bundled source records:", error);
    return getCategory(country, slug) ?? null;
  }
}

export async function adminListCategories(country?: Country) {
  await requireAdmin();
  await ensureSeeded();
  const col = await categoriesCollection();
  const docs = await col
    .find(country ? { country } : {})
    .sort({ country: 1, serviceOrder: 1, name: 1 })
    .toArray();
  return docs.map(toService);
}

export async function adminSaveCategory(data: {
  id?: string | undefined;
  name: string;
  country: Country;
  image: string;
  serviceOrder: number;
  groupIds: string[];
  sourceUrl: string;
  status: CategoryStatus;
}) {
  await requireAdmin();
  const image = await storeCategoryImage(data.image);
  await ensureSeeded();
  const col = await categoriesCollection();
  const now = new Date();
  const slug = slugify(data.name);

  if (data.id) {
    await col.updateOne(
      { _id: new ObjectId(data.id) },
      {
        $set: {
          name: data.name.trim(),
          slug,
          country: data.country,
          image,
          serviceOrder: data.serviceOrder,
          groupIds: data.groupIds,
          sourceUrl: data.sourceUrl,
          status: data.status,
          updatedAt: now,
        },
      },
    );
    const doc = await col.findOne({ _id: new ObjectId(data.id) });
    return { ok: true as const, category: doc ? toService(doc) : null };
  }

  const doc: CategoryDoc = {
    _id: new ObjectId(),
    name: data.name.trim(),
    slug,
    country: data.country,
    image,
    serviceOrder: data.serviceOrder,
    groupIds: data.groupIds,
    sourceUrl: data.sourceUrl,
    status: data.status,
    createdAt: now,
    updatedAt: now,
  };
  await col.insertOne(doc);
  return { ok: true as const, category: toService(doc) };
}

export async function adminDeleteCategory(id: string) {
  await requireAdmin();
  const col = await categoriesCollection();
  await col.deleteOne({ _id: new ObjectId(id) });
  return { ok: true as const };
}
