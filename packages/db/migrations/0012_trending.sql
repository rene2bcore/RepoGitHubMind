CREATE TABLE "followed_categories" (
	"user_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "followed_categories_user_id_category_id_pk" PRIMARY KEY("user_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "trending_candidates" (
	"repository_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"last_seen_on" date DEFAULT current_date NOT NULL,
	CONSTRAINT "trending_candidates_repository_id_category_id_pk" PRIMARY KEY("repository_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "repositories" ADD COLUMN "details_fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "followed_categories" ADD CONSTRAINT "followed_categories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "followed_categories" ADD CONSTRAINT "followed_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trending_candidates" ADD CONSTRAINT "trending_candidates_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trending_candidates" ADD CONSTRAINT "trending_candidates_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trending_candidates_category_idx" ON "trending_candidates" USING btree ("category_id","last_seen_on");