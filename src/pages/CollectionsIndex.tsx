import React, { useMemo, useState } from 'react';

import { COLLECTIONS } from '../data/catalog';
import { useCatalog } from '../lib/useCatalog';
import DressCard from '../ui/DressCard';
import { Reveal } from '../lib/motion';

/** Litere mici, fără diacritice: „Élodie” și „elodie” sunt aceeași căutare. */
const fold = (value: string): string =>
  value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Fiecare cuvânt căutat trebuie să apară în nume, în codul de catalog sau în numele colecției. */
const matchesSearch = (dress: { name: string; code?: string; collection?: string }, terms: string[]): boolean => {
  const haystack = fold([dress.name, dress.code, dress.collection].filter(Boolean).join(' '));
  return terms.every((term) => haystack.includes(term));
};

const CollectionsIndex: React.FC = () => {
  const { dresses, loading } = useCatalog();
  const [filter, setFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');

  const terms = useMemo(() => fold(query).split(/\s+/).filter(Boolean), [query]);
  const searching = terms.length > 0;

  const visible = useMemo(() => {
    const inCollection = filter === 'all' ? dresses : dresses.filter((dress) => dress.collection === filter);
    return searching ? inCollection.filter((dress) => matchesSearch(dress, terms)) : inCollection;
  }, [dresses, filter, searching, terms]);

  // Căutarea se face în toate colecțiile: un nume scris cu alt filtru activ nu
  // trebuie să dea „nimic găsit”. Filtrele pot restrânge apoi rezultatul.
  const onSearch = (value: string) => {
    setQuery(value);
    setFilter('all');
  };

  return (
    <>
      <section className="phero phero--editorial">
        <div className="phero-media">
          <img src="/images/NOBLESSE/FYA2804/FYA2804_01_plan_intreg.jpg" alt="" aria-hidden="true" />
        </div>
        <div className="phero-in">
          <p className="eyebrow eyebrow--light">Catalog</p>
          <h1 className="h2">Toate rochiile</h1>
          <p className="lead body--light">
            Rochii alese de noi, ajustate pe tine în atelierul din Oradea. Pentru Aurora, Noblesse și Amoureuse, prețul de vânzare
            este afișat pe fiecare model. Detaliile și mărimile se discută la probă.
          </p>
        </div>
      </section>

      <section className="sec sec--tight">
        <div className="search" role="search">
          <input
            className="search-input"
            type="search"
            value={query}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Caută o rochie după nume"
            aria-label="Caută o rochie după nume"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {query !== '' && (
            <button type="button" className="search-clear" aria-label="Șterge căutarea" onClick={() => setQuery('')}>
              &times;
            </button>
          )}
        </div>

        <div className="filters">
          <button className={`chip${filter === 'all' ? ' on' : ''}`} onClick={() => setFilter('all')}>
            Toate
          </button>
          {COLLECTIONS.map((item) => {
            // Ascundem doar filtrele fără rochii; numărul nu se afișează.
            const hasDresses = dresses.some((dress) => dress.collection === item.collection);
            if (!hasDresses) return null;
            return (
              <button
                key={item.slug}
                className={`chip${filter === item.collection ? ' on' : ''}`}
                onClick={() => setFilter(item.collection)}
              >
                {item.collection}
              </button>
            );
          })}
        </div>

        {loading && (
          <div className="cat-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i}>
                <div className="sk" />
                <div className="sk-line" />
              </div>
            ))}
          </div>
        )}

        {!loading && visible.length === 0 && searching && (
          <div className="state" role="status">
            <h3>Nu am găsit nicio rochie cu numele ăsta</h3>
            <p>Verifică cum e scris sau șterge căutarea ca să vezi toate rochiile.</p>
            <button type="button" className="btn" style={{ marginTop: 16 }} onClick={() => onSearch('')}>
              <span>Șterge căutarea</span>
            </button>
          </div>
        )}

        {!loading && visible.length === 0 && !searching && (
          <div className="state">
            <h3>Încă nu avem rochii încărcate aici</h3>
            <p>Colecția se completează pe măsură ce fotografiem modelele. Scrie-ne și îți trimitem ce avem în atelier.</p>
          </div>
        )}

        {!loading && visible.length > 0 && (
          <div className="cat-grid">
            {visible.map((dress, i) => (
              <DressCard key={dress.id} dress={dress} index={i} showCollection={filter === 'all'} />
            ))}
          </div>
        )}

        <Reveal style={{ marginTop: 64 }}>
          <p className="body">
            Nu găsești exact ce cauți? Vino cu o poză sau o idee și o desenăm împreună. Croitoria e la noi, deci putem
            porni de la zero.
          </p>
        </Reveal>
      </section>
    </>
  );
};

export default CollectionsIndex;
