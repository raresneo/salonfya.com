import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';

import { COLLECTIONS, collectionBySlug } from '../data/publicCatalog';
import { useCollection } from '../lib/useCatalog';
import { collectionSeo, notFoundSeo, useSeo } from '../lib/seo';
import DressCard from '../ui/DressCard';
import HeroMedia from '../ui/HeroMedia';
import { Reveal } from '../lib/motion';
import '../styles/collection-rail.css';

type CollectionPageProps = { slug?: string };

const CollectionPage: React.FC<CollectionPageProps> = ({ slug }) => {
  const params = useParams();
  const location = useLocation();
  const meta = collectionBySlug(slug || params.slug);
  const { dresses, loading } = useCollection(meta?.collection);

  // /colectia/imperial și /imperial sunt aceeași pagină: canonical pe /imperial.
  useSeo(meta ? collectionSeo(meta) : notFoundSeo(location.pathname));

  if (!meta) {
    return (
      <section className="sec" style={{ paddingTop: 'clamp(140px, 22vh, 240px)' }}>
        <p className="eyebrow">Colecție necunoscută</p>
        <h1 className="h2" style={{ marginBlock: 24 }}>
          Nu avem colecția asta
        </h1>
        <Link className="btn" to="/colectii">
          <span>Vezi toate colecțiile</span>
          <i>&rarr;</i>
        </Link>
      </section>
    );
  }

  const others = COLLECTIONS.filter((item) => item.slug !== meta.slug);

  return (
    <>
      <section className={`phero${meta.aiGenerated ? ' phero--new-collection' : ''}`}>
        <div className="phero-media">
          <HeroMedia video={meta.video} poster={meta.cover} preload="none" />
        </div>
        <div className="phero-in">
          <p className="eyebrow eyebrow--light">Colecția</p>
          <h1 className="display" style={{ fontSize: 'clamp(3rem, 8vw, 6.5rem)' }}>
            {meta.collection}
          </h1>
          <p className="lead body--light">{meta.intro}</p>
        </div>
      </section>

      <section className="sec sec--tight">
        <nav className="collection-rail" aria-label="Navigare colecții">
          {COLLECTIONS.map((item) => (
            <Link key={item.slug} to={item.path} aria-current={item.slug === meta.slug ? 'page' : undefined}>
              {item.collection}
            </Link>
          ))}
        </nav>

        {loading && (
          <div className="cat-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <div className="sk" />
                <div className="sk-line" />
              </div>
            ))}
          </div>
        )}

        {!loading && dresses.length === 0 && (
          <div className="state">
            <h3>Fotografiem încă modelele din {meta.collection}</h3>
            <p>Între timp poți vedea celelalte colecții sau ne poți scrie ca să îți trimitem pozele direct.</p>
            <Link className="btn" to="/colectii" style={{ marginTop: 16 }}>
              <span>Vezi celelalte colecții</span>
              <i>&rarr;</i>
            </Link>
          </div>
        )}

        {!loading && dresses.length > 0 && (
          <div className="cat-grid">
            {dresses.map((dress, i) => (
              <DressCard key={dress.id} dress={dress} index={i} />
            ))}
          </div>
        )}
      </section>

      <section className="sec sec--deep sec--tight">
        <Reveal as="p" className="eyebrow eyebrow--light">
          Continuă
        </Reveal>
        <Reveal as="h2" index={1} className="h2" style={{ marginBlock: 24, maxWidth: '20ch' }}>
          Vezi și <span className="it">celelalte colecții</span>
        </Reveal>
        <Reveal index={2} style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 32 }}>
          {others.map((item) => (
            <Link key={item.slug} className="btn btn--ghost" to={item.path}>
              <span>{item.collection}</span>
            </Link>
          ))}
          <Link className="btn" to="/programare">
            <span>Programează o probă</span>
            <i>&rarr;</i>
          </Link>
        </Reveal>
      </section>
    </>
  );
};

export default CollectionPage;
