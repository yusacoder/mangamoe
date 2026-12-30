"use client";

import Link from "next/link";
import {BookOpen, ChevronRight, Crown, Medal, Trophy, UserRound, UsersRound} from "lucide-react";
import {art, type Person} from "@/lib/model";
import {profileImageVariant} from "@/lib/profile-media";
import styles from "./Leaderboard.module.css";

type RankedMember = {person: Person; points: number; rank: number};
const number = new Intl.NumberFormat("tr-TR");
const placements = [1, 2, 3] as const;

function Avatar({person, large = false}: {person?: Person; large?: boolean}) {
  const photo = person?.profile.avatar;
  const src = photo ? art(profileImageVariant(photo, 256)) : "";
  return (
    <span className={large ? styles.podiumAvatar : styles.avatar} aria-hidden="true">
      <UserRound strokeWidth={1.5}/>
      {src && <img key={src} className={styles.photo} src={src} alt="" width={large ? 96 : 48} height={large ? 96 : 48} loading={large ? "eager" : "lazy"} decoding="async" onError={(e) => {e.currentTarget.hidden = true;}}/>}
    </span>
  );
}

function ProfileSlot({rank, entry}: {rank: number; entry?: RankedMember}) {
  const profile = entry?.person;
  const identity = entry ? (
    <>
      <Avatar person={profile} large/>
      <span className={styles.podiumName} title={entry.person.username}>@{entry.person.username}</span>
      <span className={styles.podiumScore} title={number.format(entry.points)}>
        <strong>{number.format(entry.points)}</strong><small>bölüm</small>
      </span>
    </>
  ) : (
    <>
      <Avatar large/>
      <span className={styles.podiumName}>Henüz yok</span>
      <span className={styles.podiumScore}><strong>—</strong><small>bölüm</small></span>
    </>
  );
  return (
    <li className={styles.slot} data-rank={rank} data-empty={!profile}>
      {rank === 1 && <Crown size={23} strokeWidth={1.7} className={styles.crown} aria-hidden="true"/>}
      {entry ? (
        <Link prefetch={false} className={styles.podiumProfile} href={"/profil/" + encodeURIComponent(entry.person.username)} aria-label={rank + ". sırada " + entry.person.username + ", " + number.format(entry.points) + " bölüm"}>
          {identity}
        </Link>
      ) : <div className={styles.podiumProfile} aria-label={rank + ". sıra boş"}>{identity}</div>}
      <div className={styles.pedestal} aria-hidden="true">
        <span className={styles.pedestalNumber}>{rank}</span>
        <span className={styles.pedestalLabel}>{rank === 1 ? "BİRİNCİ" : rank === 2 ? "İKİNCİ" : "ÜÇÜNCÜ"}</span>
      </div>
    </li>
  );
}

export default function Leaderboard({people}: {people: Person[]}) {
  // The points are supplied by the existing server-side ranking view. Do not
  // derive points from user-controlled input or expose a private account.
  const ranking: RankedMember[] = people
    .filter(person => person.profile.private !== "Evet" && !person.banned)
    .map(person => ({person, points: Number(person.profile.points)}))
    .filter(entry => Number.isFinite(entry.points) && entry.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((entry, index) => ({...entry, rank: index + 1}));

  return (
    <div className={styles.board} data-testid="reading-leaderboard">
      <section className={styles.showcase} aria-labelledby="leader-podium-title">
        <div className={styles.intro}>
          <span className={styles.trophy} aria-hidden="true"><Trophy size={25} strokeWidth={1.7}/></span>
          <div className={styles.introCopy}>
            <span className={styles.eyebrow}>MOE TOPLULUĞU</span>
            <h2 id="leader-podium-title">Okumanın zirvesi</h2>
            <p>En çok bölüm okuyan üyeler</p>
          </div>
        </div>
        <ol role="list" className={styles.podium} aria-label="İlk üç sıra">
          {placements.map(rank => <ProfileSlot key={rank} rank={rank} entry={ranking[rank - 1]}/>)}
        </ol>
      </section>

      <section className={styles.table} aria-labelledby="leader-list-title">
        <div className={styles.tableHead}>
          <h2 id="leader-list-title"><Medal aria-hidden="true" size={22}/> Tüm sıralama</h2>
          <span title={number.format(ranking.length) + " sıralanan üye"}><UsersRound aria-hidden="true" size={15}/><b>{number.format(ranking.length)}</b> üye</span>
        </div>
        {ranking.length ? (
          <>
            <div className={styles.columns} aria-hidden="true">
              <span>Sıra</span><span>Okuyucu</span><span>Bölüm</span><span/>
            </div>
            <ol role="list" className={styles.rows} aria-label="Üye sıralaması">
              {ranking.map(({person, points, rank}) => (
                <li key={person.id} data-rank={rank}>
                  <Link className={styles.row} prefetch={false} href={"/profil/" + encodeURIComponent(person.username)}
                    aria-label={rank + ". sırada " + person.username + ", " + number.format(points) + " bölüm"}>
                    <span className={styles.rank} title={String(rank)}>{rank}</span>
                    <span className={styles.member}>
                      <Avatar person={person}/>
                      <strong className={styles.username} title={person.username}>@{person.username}</strong>
                    </span>
                    <span className={styles.score} title={number.format(points) + " bölüm"}>
                      <strong>{number.format(points)}</strong><small>bölüm</small>
                    </span>
                    <ChevronRight aria-hidden="true" size={16} className={styles.arrow}/>
                  </Link>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <div className={styles.empty}>
            <BookOpen size={28} strokeWidth={1.5} aria-hidden="true"/>
            <h3>Henüz sıralama yok</h3>
            <p>Yeterli okuma verisi oluştuğunda üyeler burada yer alacak.</p>
            <Link href="/mangalar" className={styles.discover} prefetch={false}>Mangaları keşfet <ChevronRight size={15} aria-hidden="true"/></Link>
          </div>
        )}
      </section>
    </div>
  );
}
