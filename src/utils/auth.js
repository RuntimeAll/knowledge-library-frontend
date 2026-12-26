import Cookies from 'js-cookie'

const TokenKey = 'Admin-Token'
const tokenDays = 7

function tokenOptions() {
  return { path: '/', sameSite: 'Lax', secure: globalThis.location?.protocol === 'https:' }
}

export function getToken() {
  return Cookies.get(TokenKey)
}

export function setToken(token) {
  return Cookies.set(TokenKey, token, { ...tokenOptions(), expires: tokenDays })
}

export function removeToken() {
  return Cookies.remove(TokenKey, tokenOptions())
}
