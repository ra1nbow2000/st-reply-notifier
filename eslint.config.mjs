// eslint flat config。浏览器环境 + ESM；扩展跑在酒馆页面里，$ / toastr / jQuery 都是宿主注入。
export default [
    {
        files: ['index.js', 'src/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                // 宿主环境（SillyTavern 页面）注入的全局
                window: 'readonly',
                document: 'readonly',
                console: 'readonly',
                setInterval: 'readonly',
                clearInterval: 'readonly',
                setTimeout: 'readonly',
                clearTimeout: 'readonly',
                indexedDB: 'readonly',
                URL: 'readonly',
                Notification: 'readonly',
                crypto: 'readonly',
                confirm: 'readonly',
                Audio: 'readonly',
                jQuery: 'readonly',
                $: 'readonly',
                toastr: 'readonly',
            },
        },
        rules: {
            'no-undef': 'error',
            'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
        },
    },
];
