Qt.include("dom-parser.js")

var host, pagePath

function getNodeBackgroundFromStyle(node) {
    var style = node.getAttribute('style')
    if (!style) return ''
    return parseUrl(new RegExp(/(\/[a-zA-Z0-9]+)+\.[a-z]+/g).exec(style)[0])
}

function parseUrl(url) {
    if (url.indexOf('//') === 0) return 'https:' + url
    if (url.indexOf('/') === 0) return host + url
    return url
}

function s(a) {
    return a.trim()
        .replace(/&nbsp;/g, ' ') // non-break space, currently just replace with normal space
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&#x27;/g, "'")
}

function n(x) {
    return x.replace(/\D+/g, '')
}

function send(t, v) {
    WorkerScript.sendMessage({t: t, v: v})
}

function getImagesFromNodes(nodes) {
    var images = []
    nodes.forEach(function(node) {
        images.push(parseUrl(node.getAttribute('src')))
    })
    return images
}

WorkerScript.onMessage = function(message) {
    host = message.host.replace(new RegExp(/\/$/g), '') // trim trailing slashes
    pagePath = '/' + message.pagePath.replace(new RegExp(/^\//g), '')
    send('url', host + pagePath)

    var request = new XMLHttpRequest()

    request.onreadystatechange = function() {
        if (request.readyState === XMLHttpRequest.DONE) {
            if (request.status >= 200 && request.status <= 300) {
                try {
                    var dom = new Dom(request.response)
                    //send('productTitle', request.respose)
                    var meta = dom.getElementsByTagName('head')[0].getElementsByTagName('meta')

                    try {
                        var title = ''
                        meta.some(function (el) {
                            if (el.getAttribute('property') === 'og:title') {
                                title = el.getAttribute('content') || ''
                                return true // break
                            }
                        })
                        send('productTitle',title)
                    } catch(e) {
                        send('warning', "Couldn't get page title: " + e)
                        send('productTitle', '')
                    }

                    var product = dom.getElementsByClassName('product')[0]
                    if (product) { // phone, etc
                        send('j2', true)
                        var number = product.getElementsByClassName('cf-backertotal')[0]
                        send('number', n(number.textContent()))
                        send('total', n(number.parentNode.childNodes
                                        .map(function(x) { return x.nodeType === NodeType.text ? x.text : '' })
                                        .join('')
                                        .replace(/\x20+/g, ' ')
                                        ))
                        send('percentage', n(product.getElementsByClassName('cf-percent-text')[0].textContent()))
                        send('endTime', n(product.getElementsByClassName('cf-time-left')[0].getAttribute('data-end-time')))

                        send('images', getImagesFromNodes(product.getElementsByClassName('image-magnify-lightbox')))
                    } else {
                        send('j2', false)
                        var progress = dom.getElementsByTagName('progress')[0]
                        if (progress) { // assume tablet layout
                            send('number', n(progress.getAttribute('value')))
                            send('total', n(progress.getAttribute('max')))
                            send('percentage', n(progress.textContent()))
                            send('endTime', 0) // no end time :-(

                            send('images', getImagesFromNodes(dom.getElementsByTagName('main')[0].getElementsByTagName('img').filter(function (tag) {
                                var tagClass = tag.getAttribute('class')
                                return !tagClass || tagClass.indexOf('icon') === -1
                            })).filter(function (url) {
                                return url && ['shadow', 'texture', '-spin', 'lake', '-dims', 'edge'].every(function (x) { return url.indexOf(x) === -1 })
                            }))
                        } else {
                            send('layoutError')
                            return
                        }
                    }

                    send('loaded')
                } catch (e) {
                    send('error', ''+e)
                }
            } else
                send('error2', {status: request.status, response: request.response})
        }
    }

    request.open('GET', host + pagePath)
    // Try to avoid rate limits
    request.setRequestHeader('User-Agent', 'Mozilla/5.0')
    request.setRequestHeader('Accept', 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')
    request.setRequestHeader('Accept-Language', 'en-US,en;q=0.5')
    request.setRequestHeader('Upgrade-Insecure-Requests', '1')
    request.send()
}
