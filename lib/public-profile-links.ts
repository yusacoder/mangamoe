/** Keep explicitly public non-contact links while hiding Instagram/Discord from shared profiles.
 * Existing legacy data remains with its owner. Private social handles use a separate store.
 */
export function publicProfileLinks(value: string | undefined): string {
  return (value || "").split(/[,\n]+/).map(v=>v.trim()).filter(v=>{
    if(!v)return false;
    try {
      const u=new URL(v);
      if(u.protocol!=="https:" || u.username || u.password)return false;
      const host=u.hostname.toLowerCase().replace(/\.$/,"");
      const privateHost=["instagram.com","instagr.am","ig.me","discord.com","discord.gg","discordapp.com","discordapp.net","discord.new"].some(domain=>host===domain||host.endsWith("."+domain));
      return !privateHost;
    } catch {return false;}
  }).join(", ");
}
