import {handle} from '../lib/runtime.js'
export default {fetch:request=>handle(request,'webhook')}
