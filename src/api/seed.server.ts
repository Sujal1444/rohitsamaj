import { ObjectId } from "mongodb";
import bcrypt from "bcryptjs";
import { categoryGroups, listings, services, slugify } from "@/lib/directory-content";
import {
  appMetaCollection,
  categoriesCollection,
  ensureIndexes,
  listingsCollection,
  usersCollection,
} from "./db.server";
import { getEnv } from "./env.server";
import type { CategoryDoc, ListingDoc, UserDoc } from "./types.server";

function groupsForCategory(name: string) {
  return categoryGroups
    .filter((group) => group.categories?.includes(name as never))
    .map((group) => group.id)
    .filter((id) => id !== "all");
}

export async function seedDatabase() {
  await ensureIndexes();
  const env = getEnv();
  const users = await usersCollection();
  const categories = await categoriesCollection();
  const listingCol = await listingsCollection();

  const adminEmail = env.adminEmail.toLowerCase();
  const admin = await users.findOne({ email: adminEmail });
  if (!admin) {
    const now = new Date();
    const doc: UserDoc = {
      _id: new ObjectId(),
      name: env.adminName,
      email: adminEmail,
      passwordHash: await bcrypt.hash(env.adminPassword, 10),
      role: "admin",
      status: "active",
      savedListingIds: [],
      resetToken: null,
      resetExpires: null,
      createdAt: now,
      updatedAt: now,
    };
    await users.insertOne(doc);
  }

  if ((await categories.countDocuments()) === 0) {
    const now = new Date();
    const orderByCountry = new Map<string, number>();
    const docs: CategoryDoc[] = services.map((item) => {
      const serviceOrder = (orderByCountry.get(item.country) ?? 0) + 1;
      orderByCountry.set(item.country, serviceOrder);
      return {
        _id: new ObjectId(),
        name: item.name,
        slug: slugify(item.name),
        country: item.country,
        image: item.image,
        serviceOrder,
        groupIds: groupsForCategory(item.name),
        sourceUrl: item.sourceUrl,
        status: "visible",
        createdAt: now,
        updatedAt: now,
      };
    });
    if (docs.length) await categories.insertMany(docs);
  }

  // Add newly bundled categories to databases that were seeded previously.
  const newlyBundledCategories = new Set([
    "Shradhanjali",
    "Community Events",
    "Photography",
    "Real Estate",
  ]);
  const existingBundledCategories = await categories
    .find({ name: { $in: [...newlyBundledCategories] } })
    .toArray();
  const existingKeys = new Set(
    existingBundledCategories.map((item) => `${item.country}:${item.name}`),
  );
  for (const item of services.filter((service) => newlyBundledCategories.has(service.name))) {
    await categories.updateOne(
      { name: item.name, country: item.country },
      {
        $set: {
          image: item.image,
          groupIds: groupsForCategory(item.name),
          sourceUrl: item.sourceUrl,
        },
      },
    );
  }
  const missingBundledCategories = services.filter(
    (item) =>
      newlyBundledCategories.has(item.name) && !existingKeys.has(`${item.country}:${item.name}`),
  );
  if (missingBundledCategories.length) {
    const now = new Date();
    const docs: CategoryDoc[] = await Promise.all(
      missingBundledCategories.map(async (item) => {
        const highest = await categories
          .find({ country: item.country })
          .sort({ serviceOrder: -1 })
          .limit(1)
          .next();
        return {
          _id: new ObjectId(),
          name: item.name,
          slug: slugify(item.name),
          country: item.country,
          image: item.image,
          serviceOrder: (highest?.serviceOrder ?? 0) + 1,
          groupIds: groupsForCategory(item.name),
          sourceUrl: item.sourceUrl,
          status: "visible",
          createdAt: now,
          updatedAt: now,
        };
      }),
    );
    await categories.insertMany(docs);
  }

  await categories.updateMany({ status: { $exists: false } }, { $set: { status: "visible" } });
  // Keep community-highlight categories public so main-nav Community links resolve.
  await categories.updateMany(
    { name: { $in: ["Community Events", "Shradhanjali", "Real Estate"] } },
    { $set: { status: "visible", updatedAt: new Date() } },
  );

  for (const country of ["UK", "India"] as const) {
    const missingOrder = await categories
      .find({ country, serviceOrder: { $exists: false } })
      .sort({ name: 1 })
      .toArray();
    if (missingOrder.length) {
      const highest = await categories
        .find({ country, serviceOrder: { $exists: true } })
        .sort({ serviceOrder: -1 })
        .limit(1)
        .next();
      const startingOrder = (highest?.serviceOrder ?? 0) + 1;
      await categories.bulkWrite(
        missingOrder.map((doc, index) => ({
          updateOne: {
            filter: { _id: doc._id, serviceOrder: { $exists: false } },
            update: { $set: { serviceOrder: startingOrder + index } },
          },
        })),
      );
    }
  }

  if ((await listingCol.countDocuments()) === 0) {
    const now = new Date();
    const docs: ListingDoc[] = listings.map((item) => ({
      _id: new ObjectId(),
      id: item.id,
      name: item.name,
      slug: item.slug,
      category: item.category,
      directoryType: item.directoryType,
      country: item.country,
      city: item.city,
      image: item.image,
      rating: item.rating,
      reviews: item.reviews,
      phone: item.phone,
      phoneHref: item.phoneHref,
      address: item.address,
      description: item.description,
      serviceDetails: item.serviceDetails,
      sourceUrl: item.sourceUrl,
      featured: item.featured,
      listedAt: item.listedAt,
      status: "published",
      ownerId: null,
      createdAt: now,
      updatedAt: now,
    }));
    if (docs.length) await listingCol.insertMany(docs);
  }

  // Add newly bundled directory records to databases that already contain listings.
  const existingListingIds = new Set(
    (await listingCol.find({}, { projection: { id: 1 } }).toArray()).map((doc) => doc.id),
  );
  const seedMeta = await appMetaCollection().then((col) => col.findOne({ _id: "seed" }));
  const suppressedListingIds = new Set(seedMeta?.suppressedListingIds ?? []);
  const missingListings = listings.filter(
    (item) => !existingListingIds.has(item.id) && !suppressedListingIds.has(item.id),
  );
  if (missingListings.length) {
    const now = new Date();
    await listingCol.insertMany(
      missingListings.map((item) => ({
        _id: new ObjectId(),
        id: item.id,
        name: item.name,
        slug: item.slug,
        category: item.category,
        directoryType: item.directoryType,
        country: item.country,
        city: item.city,
        image: item.image,
        rating: item.rating,
        reviews: item.reviews,
        phone: item.phone,
        phoneHref: item.phoneHref,
        address: item.address,
        description: item.description,
        serviceDetails: item.serviceDetails,
        sourceUrl: item.sourceUrl,
        featured: item.featured,
        listedAt: item.listedAt,
        status: "published" as const,
        ownerId: null,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  return { ok: true as const };
}
