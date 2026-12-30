import { z } from "zod";
import { active, check, db, freshSettings, gate, identity, ip, limit } from "@/lib/server";
import { post, slug } from "@/lib/http";
import { invalidatePublic, publicTags } from "@/lib/public-cache";
import { externalLinks } from "@/lib/content-engine/links";
import { stableReaderPageId, verifyReaderPageIdentity } from "@/lib/reader-discussion-ticket";
const scopeSchema=z.enum(["all","chapter","page"]);
const chapterKind=z.enum(["native","external"]);
const labelSchema=z.string().regex(/^\d+(?:[.-]\d+)?$/).max(32);
const pageSchema=z.string().regex(/^[a-f0-9]{64}$/);
type ChapterContext={kind:"native"|"external";ref:string;label:string;source?:string};
async function chapterContext(book:string,kindValue:unknown,refValue:unknown):Promise<ChapterContext>{
  const kind=chapterKind.parse(kindValue), d=db();
  if(kind==="native"){
    const ref=z.uuid().parse(refValue);
    const r=await d.from("chapters").select("id,num,variant").eq("book",book).eq("id",ref).lte("publish_at",new Date().toISOString()).maybeSingle();
    if(r.error||!r.data)throw Error("forbidden");
    return {kind,ref,label:r.data.variant||String(r.data.num)};
  }
  const ref=labelSchema.parse(refValue);
  // Match the same enabled external reader configuration, without fetching or
  // inspecting additional third-party content. Exact link only.
  const rows=check(await d.from("moe_matches").select("external,links,moe_sources!inner(name,enabled,publish)").eq("book",book).eq("decision","yes").eq("moe_sources.name","Toontaku").eq("moe_sources.enabled",true).eq("moe_sources.publish",false).not("links","is",null));
  const found=rows.flatMap(m=>externalLinks(m.external,m.links)).find(x=>x.label===ref&&x.url.startsWith("https://toontaku.com/seri/"));
  if(!found)throw Error("forbidden");
  return {kind,ref,label:ref,source:found.url};
}
function comesAfter(a:string,b:string){
  if(a===b)return false;
  if(!/^\d+([.-]\d+)?$/.test(a)||!/^\d+([.-]\d+)?$/.test(b))return true;
  const x=a.split(/[.-]/).map(Number),y=b.split(/[.-]/).map(Number);
  return x[0]>y[0]||x[0]===y[0]&&(x[1]||0)>(y[1]||0);
}
function futureSpoiler(r:{chapter_id?:string|null;external_label?:string|null;chapter_label?:string|null;page_id?:string|null},context?:ChapterContext,currentPage?:string|null){
  if(!r.chapter_id&&!r.external_label)return false;
  if(!context)return true;
  const same=context.kind==="native"?r.chapter_id===context.ref:r.external_label===context.ref;
  // Any other panel in this chapter is conservatively treated as a possible spoiler:
  // page ordinals can change after a reordering; never use a historic ordinal to reveal it.
  return same?!!r.page_id&&r.page_id!==currentPage:comesAfter(r.chapter_label||"",context.label);
}
async function blocked(member:string,other:string){
  const d=db();
  const r=await d.from("activity").select("id").eq("kind","block").or("and(member.eq."+member+",subject.eq."+other+"),and(member.eq."+other+",subject.eq."+member+")").limit(1);
  if(r.error||r.data.length)throw Error("forbidden");
}

const uuid = z.uuid(),
  text = z.string().trim().min(1).max(2500);
const headers = { "Cache-Control": "private, no-store" };
async function published(book: string) {
  const d = db();
  const item = await d
    .from("items")
    .select("id")
    .eq("id", slug.parse(book))
    .eq("kind", "manga")
    .lte("publish_at", new Date().toISOString())
    .maybeSingle();
  if (item.error || !item.data) throw Error("forbidden");
}
export async function GET(req: Request) {
  try {
    if (!active) throw Error("offline");
    await limit("discussion:read:" + (await ip()), 180);
    const q = new URL(req.url).searchParams,
      book = slug.parse(q.get("book")),
      page = z.coerce
        .number()
        .int()
        .min(0)
        .max(10000)
        .parse(q.get("page") || 0);
    const root = q.get("root"),
      focus = q.get("focus"),
      sort = q.get("sort");
    await published(book);
    const d = db(), actor=await identity(),
      {user}=actor,
      size = root ? 10 : 15,
      scope=scopeSchema.parse(q.get("scope")||"all"),
      config=await freshSettings();
    const context=q.has("chapterKind")?await chapterContext(book,q.get("chapterKind"),q.get("chapterRef")):undefined;
    const currentPage=q.has("pageId")?pageSchema.parse(q.get("pageId")):undefined;
    const blockRows=user?check(await d.from("activity").select("member,subject").eq("kind","block").or("member.eq."+user.id+",subject.eq."+user.id).limit(2000)):[];
    const blockedIds=[...new Set(blockRows.map(x=>x.member===user?.id?x.subject:x.member).filter(x=>uuid.safeParse(x).success))];
    if(config.maintenance==="Evet"&&!actor.owner)throw Error("forbidden");
    if(scope!=="all"&&(!context||config.members==="Evet"&&!user))throw Error("forbidden");
    if(scope==="page"&&!currentPage)throw Error("forbidden");
    const scoped=(count=false)=>{
      let query=d.from("manga_comment_list").select("*",count?{count:"exact",head:true}:undefined).eq("book",book);
      if(config.members==="Evet"&&!user)query=query.is("chapter_id",null).is("external_label",null);
      if(blockedIds.length)query=query.not("member","in","("+blockedIds.join(",")+")");
      if(scope!=="all"&&context)query=context.kind==="native"?query.eq("chapter_id",context.ref):query.eq("external_label",context.ref);
      if(scope==="page")query=query.eq("page_id",currentPage!);
      return query;
    };
    if(q.get("countOnly")==="1"){
      const count=await scoped(true).eq("deleted",false);
      if(count.error)throw Error("database");
      return Response.json({count:count.count??0},{headers});
    }
    let rows=scoped();
    if (root) {
      const p = await scoped()
        .eq("id", uuid.parse(root))
        .is("root", null)
        .maybeSingle();
      if (p.error || !p.data) throw Error("forbidden");
      rows = rows.eq("root", root);
    } else rows = rows.is("root", null).order("pinned", { ascending: false });
    const col = root
      ? "created_at"
      : sort === "oldest" || sort === "newest"
        ? "created_at"
        : sort === "replies"
          ? "replies"
          : "likes";
    const result = check(
        await rows
          .order(col, { ascending: !!root || sort === "oldest" })
          .order("created_at", { ascending: !!root || sort === "oldest" })
          .order("id")
          .range(page * size, page * size + size),
      ),
      data = result.slice(0, size);
    if (focus && page === 0) {
      let query = scoped().eq("id", uuid.parse(focus));
      query = root ? query.eq("root", root) : query.is("root", null);
      const found = await query.maybeSingle();
      if (
        !found.error &&
        found.data &&
        !data.some((r) => r.id === found.data.id)
      )
        data.unshift(found.data);
    }
    const ids = [...new Set(data.map((r) => r.member))];
    const people = ids.length
      ? check(
          await d
            .from("desk_access")
            .select("id,username,role,profile,duties")
            .in("id", ids)
            .eq("banned", false),
        )
      : [];
    const reactions = user&&data.length?(await Promise.all(
      ["native","legacy"].map(async source=>{
        const ids=data.filter(r=>r.source===source||source==="native"&&!r.source).map(r=>r.id);
        return ids.length?check(await d.from(source==="legacy"?"comment_likes":"manga_comment_likes").select("comment").eq("member",user.id).in("comment",ids)):[];
      })
    )).flat():[];
    const ratings = ids.length
      ? check(
          await d
            .from("manga_reviews")
            .select("member,stars")
            .eq("book", book)
            .eq("hidden", false)
            .in("member", ids),
        )
      : [];
    const mapped = data.map((r) => {
      const p = people.find((p) => p.id === r.member);
      return {
        ...r,
        body: r.deleted ? "" : r.body,
        futureSpoiler:futureSpoiler(r,context,currentPage),
        stars: ratings.find((x) => x.member === r.member)?.stars,
        person: p
          ? {
              id: p.id,
              username: p.username,
              role: p.role, duties:p.duties,
              profile:
                p.profile.private === "Evet" && p.id !== user?.id
                  ? {}
                  : {
                      avatar: p.profile.avatar,
                      badge: p.profile.badge,
                      frame: p.profile.frame,
                    },
            }
          : undefined,
        reacted: reactions.some((x) => x.comment === r.id),
      };
    });
    if (root)
      return Response.json(
        { rows: mapped, more: result.length > size },
        { headers },
      );
    const [summary, mine, count] = await Promise.all([
      d
        .from("review_public_metrics")
        .select("*")
        .eq("book", book)
        .maybeSingle(),
      user
        ? d
            .from("manga_reviews")
            .select("stars,hidden")
            .eq("member", user.id)
            .eq("book", book)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      scoped(true).eq("deleted",false),
    ]);
    if (summary.error || mine.error || count.error) throw Error("database");
    return Response.json(
      {
        rows: mapped,
        more: result.length > size,
        summary: summary.data,
        mine: mine.data,
        count: count.count ?? 0,
      },
      { headers },
    );
  } catch (e) {
    return Response.json(
      { error: true },
      {
        headers,
        status: e instanceof Error && e.message === "rate" ? 429 : 403,
      },
    );
  }
}
export const POST = post(async (v) => {
  const book = slug.parse(v.book),
    action = z
      .enum(["rate", "unrate", "save", "edit", "delete", "react", "report"])
      .parse(v.action);
  const { user, d, restrictions, owner } = await gate(),
    member = user.id;
  if (restrictions?.includes("mute") && ["save","edit"].includes(action)) throw Error("forbidden");
  if (v.expectedMember !== member) throw Error("forbidden");
  await published(book);
  if((await freshSettings()).maintenance==="Evet"&&!owner)throw Error("forbidden");
  await limit(
    "discussion:" + member + ":" + action,
    action === "save" ? 5 : 12,
    60,
  );
  const restriction = await d
    .from("community_restrictions")
    .select("member")
    .eq("member", member)
    .maybeSingle();
  if (
    restriction.error ||
    (restriction.data && !["delete", "unrate"].includes(action))
  )
    throw Error("forbidden");
  if (action === "rate" || action === "unrate") {
    const prior = await d
      .from("manga_reviews")
      .select("hidden")
      .eq("member", member)
      .eq("book", book)
      .maybeSingle();
    if (prior.error || prior.data?.hidden) throw Error("forbidden");
    if (action === "unrate")
      await d
        .from("manga_reviews")
        .delete()
        .eq("member", member)
        .eq("book", book)
        .throwOnError();
    else
      await d
        .from("manga_reviews")
        .upsert(
          {
            member,
            book,
            stars: z.number().int().min(1).max(5).parse(v.stars),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "member,book" },
        )
        .throwOnError();
    invalidatePublic(publicTags.metrics);
    return;
  }
  if(action==="save"){
    const id=uuid.parse(v.id), parent=v.parent?uuid.parse(v.parent):null;
    const body=text.parse(v.body),spoiler=v.spoiler===true;
    let chapter_id:string|null=null,external_label:string|null=null,external_url:string|null=null,page_id:string|null=null,page_position:number|null=null;
    let legacy=false, parentRow;
    if(parent){
      const p=await d.from("manga_comment_list").select("*").eq("book",book).eq("id",parent).maybeSingle();
      if(p.error||!p.data||p.data.deleted)throw Error("forbidden");
      parentRow=p.data;
      await blocked(member,p.data.member);
      legacy=p.data.source==="legacy";
      if(legacy)chapter_id=p.data.chapter_id;
    }else{
      const scope=scopeSchema.parse(v.scope||"all");
      if(scope!=="all"){
        const context=await chapterContext(book,v.chapterKind,v.chapterRef);
        if(context.kind==="native")chapter_id=context.ref;
        else {external_label=context.ref;external_url=context.source!;}
        if(scope==="page"){
          const verified=verifyReaderPageIdentity(v.pageTicket,member,book,context.kind,context.ref,context.source);
          page_id=verified.page;page_position=verified.position;
          if(context.kind==="native"){
            // Validate the stable identity against actual current chapter media,
            // including alternate editions, not temporary signed storage URLs.
            const [files,editions]=await Promise.all([
              d.from("pages").select("path,position").eq("chapter",context.ref).order("position"),
              d.from("moe_versions").select("paths").eq("chapter",context.ref)
            ]);
            if(files.error||editions.error)throw Error("database");
            const paths=files.data.map(x=>x.path);
            const ordered=[paths,...editions.data.map(x=>x.paths as string[])];
            const positions=ordered.map(list=>list.findIndex(path=>stableReaderPageId("native",context.ref,path)===page_id)+1).filter(n=>n>0);
            if(!positions.length)throw Error("forbidden");
            page_position=positions.includes(verified.position)?verified.position:positions[0];
          }
        }
      }
    }
    const table=legacy?"chapter_comments":"manga_comments";
    const payload:Record<string,string|number|boolean|null>=legacy?{id,member,chapter:chapter_id,parent,body,spoiler}:{id,member,book,parent,body,spoiler,chapter_id,external_label,external_url,page_id,page_position};
    const result=await d.from(table).insert(payload);
    if(result.error){
      if(result.error.code!=="23505")throw Error("database");
      const prior=await d.from(table).select("*").eq("id",id).maybeSingle();
      const p=prior.data;
      if(prior.error||!p||p.member!==member||p.parent!==parent||p.body!==body||p.spoiler!==spoiler||
        (legacy?p.chapter!==chapter_id:p.book!==book||p.chapter_id!==(parentRow?.chapter_id??chapter_id)||p.external_label!==(parentRow?.external_label??external_label)||p.page_id!==(parentRow?.page_id??page_id)))throw Error("conflict");
    }
    return {id};
  }
  const id=uuid.parse(v.id);
  const native=await d.from("manga_comments").select("*").eq("id",id).eq("book",book).maybeSingle();
  if(native.error)throw Error("database");
  let legacy=false,row=native.data;
  if(!row){
    const old=await d.from("chapter_comments").select("*").eq("id",id).maybeSingle();
    if(old.error||!old.data)throw Error("forbidden");
    await chapterContext(book,"native",old.data.chapter);
    legacy=true;row=old.data;
  }
  const table=legacy?"chapter_comments":"manga_comments";
  const likes=legacy?"comment_likes":"manga_comment_likes";
  if(!legacy&&row.chapter_id)await chapterContext(book,"native",row.chapter_id);
  if(!legacy&&row.external_label)await chapterContext(book,"external",row.external_label);
  if (action === "edit" || action === "delete") {
    if (
      row.member !== member ||
      row.deleted ||
      (row.hidden && action === "edit")
    )
      throw Error("forbidden");
    await d
      .from(table)
      .update(
        action === "delete"
          ? { deleted: true, body:"[silindi]", updated_at: new Date().toISOString() }
          : {
              body: text.parse(v.body),
              spoiler: v.spoiler === true,
              updated_at: new Date().toISOString(),
            },
      )
      .eq("id", id)
      .eq("member", member)
      .throwOnError();
    return;
  }
  if (row.deleted || row.hidden || row.member === member)
    throw Error("forbidden");
  const visible = await d
    .from("manga_comment_list")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  if (visible.error || !visible.data) throw Error("forbidden");
  if (action === "report") {
    const subject=legacy?"comment":"discussion";
    await d
      .from("community_reports")
      .upsert(
        { member, [subject]: id, reason: text.max(1000).parse(v.reason) },
        { onConflict: "member,"+subject, ignoreDuplicates: true },
      )
      .throwOnError();
    return;
  }
  await blocked(member,row.member);
  if (v.selected === false)
    await d
      .from(likes)
      .delete()
      .eq("member", member)
      .eq("comment", id)
      .throwOnError();
  else
    await d
      .from(likes)
      .upsert(
        { member, comment: id },
        { onConflict: "member,comment", ignoreDuplicates: true },
      )
      .throwOnError();
});
