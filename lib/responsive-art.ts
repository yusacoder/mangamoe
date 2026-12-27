import { getImageProps } from "next/image";

/** Only finite, repository-owned, public raster assets are eligible for the
 * shared Next image cache. Unknown/external and signed URLs are fetched directly. */
const localArt = /^\/(?:ronin|cover-[0-5])\.webp$/;
export function artImage(src:string, alt:string, sizes:string, width:number,height:number) {
  if(localArt.test(src)){
    const {props}=getImageProps({src,alt,width,height,sizes,quality:85});
    return props;
  }
  return {src,alt,width,height,srcSet:undefined};
}
export const coverSizes = "(max-width: 680px) 43vw, (max-width: 940px) 29vw, (max-width: 1120px) 23vw, (max-width: 1700px) 15vw, 238px";
