const pokemonList = document.getElementById('pokemonList')
const loadMoreButton = document.getElementById('loadMoreButton')
const searchInput = document.getElementById('searchInput')
const typeFilter = document.getElementById('typeFilter')
const generationFilter = document.getElementById('generationFilter')
const listStatus = document.getElementById('listStatus')
const dialog = document.getElementById('pokemonDialog')
const dialogBody = document.getElementById('dialogBody')
const closeDialog = document.getElementById('closeDialog')

const typeLabels = {
    normal: 'Normal', fighting: 'Lutador', flying: 'Voador', poison: 'Venenoso',
    ground: 'Terrestre', rock: 'Pedra', bug: 'Inseto', ghost: 'Fantasma',
    steel: 'Aço', fire: 'Fogo', water: 'Água', grass: 'Grama', electric: 'Elétrico',
    psychic: 'Psíquico', ice: 'Gelo', dragon: 'Dragão', dark: 'Sombrio', fairy: 'Fada'
}
const pageSize = 24
const detailCache = new Map()
const typeCache = new Map()
let indexRequest = null
let results = []
let shown = 0
let generation = 0
let loading = false
let replacing = false
let dialogTrigger = null
let closeTimer

const generations = [
    'I · Kanto', 'II · Johto', 'III · Hoenn', 'IV · Sinnoh', 'V · Unova',
    'VI · Kalos', 'VII · Alola', 'VIII · Galar / Hisui', 'IX · Paldea'
]
generations.forEach((label, i) => generationFilter.add(new Option(label, String(i + 1))))

for (const [value, label] of Object.entries(typeLabels)) {
    typeFilter.add(new Option(label, value))
}

function normalizeSearch(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[-\s]+/g, ' ').trim()
}

function editDistance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
        const row = [i]
        for (let j = 1; j <= b.length; j++) {
            row[j] = Math.min(row[j - 1] + 1, previous[j] + 1,
                previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
        }
        previous = row
    }
    return previous[b.length]
}

function matchesSearch(entry, query) {
    if (!query) return true
    if (/^\d+$/.test(query)) return entry.number === Number(query)
    const name = normalizeSearch(entry.name)
    if (name.includes(query)) return true
    if (query.length < 4) return false
    const tolerance = query.length >= 8 ? 2 : 1
    return Math.abs(name.length - query.length) <= tolerance &&
        editDistance(name, query) <= tolerance
}

function belongsToGeneration(name, species) {
    let candidate = name
    while (candidate) {
        if (species.has(candidate)) return true
        const separator = candidate.lastIndexOf('-')
        if (separator < 0) return false
        candidate = candidate.slice(0, separator)
    }
    return false
}

function showSkeletons() {
    const fragment = document.createDocumentFragment()
    for (let i = 0; i < 8; i++) {
        const item = makeElement('li', 'skeleton-card')
        item.setAttribute('aria-hidden', 'true')
        item.append(makeElement('span'), makeElement('span'), makeElement('span'))
        fragment.append(item)
    }
    pokemonList.replaceChildren(fragment)
}

function labelType(type) {
    return typeLabels[type] || type
}

function makeElement(tag, className, text) {
    const element = document.createElement(tag)
    if (className) element.className = className
    if (text !== undefined) element.textContent = text
    return element
}

function makeCard(pokemon) {
    const item = makeElement('li', 'card-item')
    const button = makeElement('button', 'pokemon ' + pokemon.type)
    button.type = 'button'
    button.setAttribute('aria-label', 'Ver detalhes de ' + pokemon.name)
    const number = makeElement('span', 'number', '#' + String(pokemon.number).padStart(3, '0'))
    const name = makeElement('span', 'name', pokemon.name.replaceAll('-', ' '))
    const detail = makeElement('span', 'detail')
    const types = makeElement('span', 'types')
    for (const type of pokemon.types) {
        types.append(makeElement('span', 'type ' + type, labelType(type)))
    }
    detail.append(types)
    if (pokemon.photo) {
        const image = makeElement('img')
        image.src = pokemon.photo
        image.alt = ''
        image.loading = 'lazy'
        image.width = 112
        image.height = 112
        detail.append(image)
    }
    button.append(number, name, detail)
    button.addEventListener('click', () => openDetails(pokemon, button))
    item.append(button)
    return item
}

function getDetail(entry) {
    if (!detailCache.has(entry.url)) {
        const request = pokeApi.getPokemonDetail(entry).catch(error => {
            detailCache.delete(entry.url)
            throw error
        })
        detailCache.set(entry.url, request)
    }
    return detailCache.get(entry.url)
}

async function loadPage(token) {
    if (loading || shown >= results.length) return
    loading = true
    loadMoreButton.hidden = false
    loadMoreButton.disabled = true
    loadMoreButton.textContent = 'Carregando…'
    listStatus.textContent = 'Carregando Pokémon…'
    const page = results.slice(shown, shown + pageSize)
    try {
        const pokemon = await Promise.all(page.map(getDetail))
        if (token !== generation) return
        const fragment = document.createDocumentFragment()
        pokemon.forEach(entry => fragment.append(makeCard(entry)))
        if (replacing) {
            pokemonList.replaceChildren(fragment)
            replacing = false
            pokemonList.classList.remove('is-updating')
            pokemonList.inert = false
        } else {
            pokemonList.append(fragment)
        }
        shown += pokemon.length
        listStatus.textContent = shown + ' de ' + results.length + ' Pokémon'
        loadMoreButton.hidden = shown >= results.length
        loadMoreButton.textContent = 'Carregar mais'
    } catch (error) {
        if (token !== generation) return
        pokemonList.replaceChildren()
        pokemonList.classList.remove('is-updating')
        pokemonList.inert = false
        listStatus.textContent = 'Não foi possível carregar os cards. Tente novamente.'
        loadMoreButton.hidden = false
        loadMoreButton.textContent = 'Tentar novamente'
    } finally {
        if (token === generation) {
            loading = false
            loadMoreButton.disabled = false
        }
    }
}

async function updateCollection() {
    const token = ++generation
    loading = false
    shown = 0
    results = []
    replacing = true
    if (pokemonList.querySelector('.card-item')) {
        pokemonList.classList.add('is-updating')
        pokemonList.inert = true
    } else {
        showSkeletons()
    }
    loadMoreButton.hidden = true
    listStatus.textContent = 'Buscando Pokémon…'
    const query = normalizeSearch(searchInput.value.trim().replace(/^#/, ''))
    const type = typeFilter.value
    const selectedGeneration = generationFilter.value
    try {
        if (!indexRequest) {
            indexRequest = pokeApi.getPokemonIndex().catch(error => {
                indexRequest = null
                throw error
            })
        }
        const index = await indexRequest
        let members = null
        if (type) {
            if (!typeCache.has(type)) {
                const request = pokeApi.getTypeMembers(type).catch(error => {
                    typeCache.delete(type)
                    throw error
                })
                typeCache.set(type, request)
            }
            members = await typeCache.get(type)
        }
        let species = null
        if (selectedGeneration) species = await pokeApi.getGenerationSpecies(selectedGeneration)
        if (token !== generation) return
        results = index.filter(entry =>
            (!members || members.has(entry.url)) &&
            (!species || belongsToGeneration(entry.name, species)) &&
            matchesSearch(entry, query)
        )
        if (!results.length) {
            pokemonList.replaceChildren()
            pokemonList.classList.remove('is-updating')
            pokemonList.inert = false
            listStatus.textContent = 'Nenhum Pokémon encontrado.'
            return
        }
        await loadPage(token)
    } catch (error) {
        if (token !== generation) return
        pokemonList.replaceChildren()
        pokemonList.classList.remove('is-updating')
        pokemonList.inert = false
        listStatus.textContent = 'Não foi possível consultar a PokéAPI. Tente novamente.'
        loadMoreButton.textContent = 'Tentar novamente'
        loadMoreButton.hidden = false
    }
}

function renderDetails(pokemon) {
    const title = makeElement('h2', 'dialog-title', pokemon.name.replaceAll('-', ' '))
    title.id = 'dialogTitle'
    const number = makeElement('p', 'dialog-number', '#' + String(pokemon.number).padStart(3, '0'))
    const hero = makeElement('div', 'dialog-hero ' + pokemon.type)
    hero.append(number, title)
    if (pokemon.photo) {
        const image = makeElement('img')
        image.src = pokemon.photo
        image.alt = ''
        hero.append(image)
    }
    const types = makeElement('div', 'dialog-types')
    pokemon.types.forEach(type => types.append(makeElement('span', 'type ' + type, labelType(type))))
    const facts = makeElement('div', 'facts')
    const addFact = (label, value) => {
        const fact = makeElement('div', 'fact')
        fact.append(makeElement('span', 'fact-label', label), makeElement('strong', '', value))
        facts.append(fact)
    }
    addFact('Altura', (pokemon.height / 10).toLocaleString('pt-BR') + ' m')
    addFact('Peso', (pokemon.weight / 10).toLocaleString('pt-BR') + ' kg')
    addFact('Habilidades', pokemon.abilities.map(name => name.replaceAll('-', ' ')).join(', '))
    const statsTitle = makeElement('h3', '', 'Estatísticas base')
    const stats = makeElement('dl', 'stats')
    const statLabels = {
        hp: 'HP', attack: 'Ataque', defense: 'Defesa', 'special-attack': 'Ataque especial',
        'special-defense': 'Defesa especial', speed: 'Velocidade'
    }
    pokemon.stats.forEach(stat => {
        const row = makeElement('div', 'stat')
        row.append(makeElement('dt', '', statLabels[stat.name] || stat.name),
            makeElement('dd', '', String(stat.value)))
        stats.append(row)
    })
    dialogBody.replaceChildren(hero, types, facts, statsTitle, stats)
    renderExtraDetails(pokemon, dialogBody)
}

function openDetails(pokemon, trigger) {
    clearTimeout(closeTimer)
    dialog.classList.remove('closing')
    dialogTrigger = trigger
    renderDetails(pokemon)
    dialog.showModal()
    closeDialog.focus()
}

function finishClose() {
    invalidateDetails()
    clearTimeout(closeTimer)
    if (dialog.open) dialog.close()
    dialog.classList.remove('closing')
    if (dialogTrigger?.isConnected) dialogTrigger.focus()
    dialogTrigger = null
}

function requestClose() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        finishClose()
        return
    }
    if (dialog.classList.contains('closing')) return
    dialog.classList.add('closing')
    closeTimer = setTimeout(finishClose, 180)
}

closeDialog.addEventListener('click', requestClose)
dialog.addEventListener('cancel', event => {
    event.preventDefault()
    requestClose()
})
dialog.addEventListener('click', event => {
    if (event.target === dialog) requestClose()
})
let searchTimer
searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(updateCollection, 200)
})
generationFilter.addEventListener('change', () => {
    clearTimeout(searchTimer)
    updateCollection()
})

typeFilter.addEventListener('change', () => {
    clearTimeout(searchTimer)
    updateCollection()
})
loadMoreButton.addEventListener('click', () => {
    if (!results.length) updateCollection()
    else loadPage(generation)
})
updateCollection()