const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')

class Element {
    constructor() {
        this.children = []
        this.events = {}
        this.value = ''
        this.textContent = ''
        const classes = new Set()
        this.classList = {
            add: value => classes.add(value),
            remove: value => classes.delete(value),
            contains: value => classes.has(value)
        }
    }
    append(...nodes) { this.children.push(...nodes) }
    prepend(...nodes) { this.children.unshift(...nodes) }
    replaceChildren(...nodes) { this.children = nodes }
    add(node) { this.children.push(node) }
    setAttribute() {}
    addEventListener(name, callback) { this.events[name] = callback }
    querySelector() { return null }
    showModal() { this.open = true }
    close() { this.open = false }
    focus() {}
}

function setup() {
    const elements = new Map()
    const document = {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, new Element())
            return elements.get(id)
        },
        createElement: () => new Element(),
        createDocumentFragment: () => new Element()
    }
    const entries = [
        { name: 'bulbasaur', url: 'https://test/pokemon/1/' },
        { name: 'charmander', url: 'https://test/pokemon/4/' }
    ]
    const species = [
        { name: 'bulbasaur', url: 'https://test/species/1/' },
        { name: 'charmander', url: 'https://test/species/4/' }
    ]
    const context = vm.createContext({
        document, setTimeout, clearTimeout,
        Option: class { constructor(label, value) { this.value = value } },
        window: { matchMedia: () => ({ matches: true }) },
        fetch: async url => ({
            ok: true,
            json: async () => {
                if (url.includes('?limit=')) return { results: entries }
                if (url.includes('/generation/')) return { pokemon_species: [species[0]] }
                if (url.includes('/type/grass/')) return {
                    pokemon: [{ pokemon: entries[0] }],
                    damage_relations: { double_damage_from: [{ name: 'fire' }] }
                }
                if (url.includes('/encounters')) return [{
                    location_area: { name: 'route-1' },
                    version_details: [{
                        version: { name: 'red' },
                        encounter_details: [{
                            min_level: 2, max_level: 3, condition_values: [], method: { name: 'walk' }
                        }]
                    }]
                }]
                if (url.includes('/species/')) return {
                    varieties: [{ is_default: true, pokemon: entries[0] }],
                    evolution_chain: { url: 'https://test/chain/1/' }
                }
                if (url.includes('/chain/')) return {
                    chain: { species: species[0], evolution_details: [], evolves_to: [] }
                }
                const id = Number(url.split('/').filter(Boolean).pop())
                return {
                    id, name: entries.find(entry => entry.url === url).name,
                    species: species[id === 1 ? 0 : 1],
                    types: [{ type: { name: 'grass' } }],
                    sprites: {}, abilities: [], stats: [], height: 7, weight: 69
                }
            }
        })
    })
    for (const file of ['pokemon-model.js', 'poke-api.js', 'details.js', 'main.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', file), 'utf8'), context)
    }
    return { document, run: source => vm.runInContext(source, context) }
}

test('search, generation, defenses and detail navigation', async () => {
    const { document, run } = setup()
    await run('updateCollection()')
    assert.match(document.getElementById('listStatus').textContent, /2 de 2/)
    assert.ok(run("matchesSearch({ name: 'pikachu', number: 25 }, 'pikchu')"))
    assert.ok(run("matchesSearch({ name: 'bulbasaur', number: 1 }, '001')"))
    assert.ok(!run("matchesSearch({ name: 'bulbasaur', number: 1 }, '25')"))
    assert.equal(run("calculateDefenses([{damage_relations:{double_damage_from:[{name:'fire'}]}},{damage_relations:{double_damage_from:[{name:'fire'}]}}]).get('fire')"), 4)
    document.getElementById('generationFilter').value = '1'
    await run('updateCollection()')
    assert.match(document.getElementById('listStatus').textContent, /1 de 1/)
    document.getElementById('searchInput').value = 'charmander'
    await run('updateCollection()')
    assert.match(document.getElementById('listStatus').textContent, /Nenhum/)
    await run("getDetail({url:'https://test/pokemon/1/'}).then(p => openDetails(p, document.getElementById('pokemonList')))")
    assert.ok(document.getElementById('pokemonDialog').open)
    await run("navigateToSpecies('https://test/species/1/')")
    run('requestClose()')
    assert.ok(!document.getElementById('pokemonDialog').open)
})