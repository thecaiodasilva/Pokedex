const pokeApi = {}
const apiBase = 'https://pokeapi.co/api/v2'
const responseCache = new Map()

function fetchJson(url) {
    if (!responseCache.has(url)) {
        const request = fetch(url).then(response => {
            if (!response.ok) throw new Error(`Falha ao carregar dados (${response.status}).`)
            return response.json()
        }).catch(error => {
            responseCache.delete(url)
            throw error
        })
        responseCache.set(url, request)
    }
    return responseCache.get(url)
}

function convertPokeApiDetailToPokemon(detail) {
    const pokemon = new Pokemon()
    pokemon.number = detail.id
    pokemon.name = detail.name
    pokemon.types = detail.types.map(slot => slot.type.name)
    pokemon.type = pokemon.types[0]
    pokemon.photo = detail.sprites?.other?.home?.front_default || detail.sprites?.front_default
    pokemon.height = detail.height
    pokemon.weight = detail.weight
    pokemon.abilities = detail.abilities.map(slot => slot.ability.name)
    pokemon.stats = detail.stats.map(stat => ({ name: stat.stat.name, value: stat.base_stat }))
    pokemon.speciesUrl = detail.species?.url
    return pokemon
}

pokeApi.getPokemonDetail = async entry =>
    convertPokeApiDetailToPokemon(await fetchJson(entry.url))

pokeApi.getPokemonIndex = async () => {
    const data = await fetchJson(`${apiBase}/pokemon?limit=10000`)
    return data.results.map(entry => ({
        ...entry,
        number: Number(entry.url.split('/').filter(Boolean).pop())
    }))
}

pokeApi.getTypeMembers = async type => {
    const data = await fetchJson(`${apiBase}/type/${encodeURIComponent(type)}/`)
    return new Set(data.pokemon.map(entry => entry.pokemon.url))
}

pokeApi.getGenerationSpecies = async generation => {
    const data = await fetchJson(`${apiBase}/generation/${generation}/`)
    return new Set(data.pokemon_species.map(species => species.name))
}

pokeApi.getPokemons = async (offset = 0, limit = 5) => {
    const data = await fetchJson(`${apiBase}/pokemon?offset=${offset}&limit=${limit}`)
    return Promise.all(data.results.map(pokeApi.getPokemonDetail))
}

pokeApi.getEncounters = id => fetchJson(`${apiBase}/pokemon/${id}/encounters`)
pokeApi.getType = type => fetchJson(`${apiBase}/type/${encodeURIComponent(type)}/`)
pokeApi.getSpecies = url => fetchJson(url)
pokeApi.getEvolution = url => fetchJson(url)